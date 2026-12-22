/**
 * @file AWS S3 storage adapter supporting presigned PUT uploads, head-byte inspection,
 * staging-to-files promotion, presigned GET delivery, range streaming, and ListObjectsV2 reaping.
 */
const {
    S3Client,
    PutObjectCommand,
    HeadObjectCommand,
    GetObjectCommand,
    CopyObjectCommand,
    DeleteObjectCommand,
    ListObjectsV2Command,
} = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const AppError = require("../utils/AppError");
const logger = require("../utils/logger");
const { isSafeSingleSegment, buildInvalidKeyError } = require("./localStorageAdapter");

const DEFAULT_HEAD_BYTES = 512;
const DEFAULT_LIST_MAX_KEYS = 1000;

let cachedClient = null;
let cachedClientKey = null;

const getS3Config = () => ({
    region: String(process.env.AWS_REGION || "").trim(),
    bucket: String(process.env.AWS_S3_BUCKET || "").trim(),
    endpoint: String(process.env.AWS_S3_ENDPOINT || "").trim(),
    forcePathStyle: String(process.env.AWS_S3_FORCE_PATH_STYLE || "").trim().toLowerCase() === "true",
    keyPrefix: String(process.env.S3_KEY_PREFIX || "").trim().replace(/^\/+|\/+$/g, ""),
});

/**
 * Verifies required S3 environment variables (`AWS_REGION` and `AWS_S3_BUCKET`).
 */
const assertS3Config = () => {
    const config = getS3Config();
    if (!config.region || !config.bucket) {
        throw new AppError(
            "S3 storage is not properly configured (AWS_REGION and AWS_S3_BUCKET are required)",
            500
        );
    }
    return config;
};

const buildClientOptions = (config) => ({
    region: config.region,
    // Keep presigned PUT URLs free of SDK-computed CRC32 headers so browser XHR PUTs succeed.
    requestChecksumCalculation: "WHEN_REQUIRED",
    ...(config.endpoint ? { endpoint: config.endpoint, forcePathStyle: config.forcePathStyle } : {}),
});

const getS3Client = (config) => {
    const cacheKey = `${config.region}|${config.endpoint}|${config.forcePathStyle}`;
    if (cachedClient && cachedClientKey === cacheKey) return cachedClient;
    cachedClient = new S3Client(buildClientOptions(config));
    cachedClientKey = cacheKey;
    return cachedClient;
};

const resetClientCache = () => {
    cachedClient = null;
    cachedClientKey = null;
};

const assertSafeKeySegment = (segment) => {
    if (!isSafeSingleSegment(segment)) throw buildInvalidKeyError();
};

const buildFolderPrefix = (keyPrefix, folder) =>
    [keyPrefix, folder].filter(Boolean).join("/");

const toStagingKey = (stagingKey, keyPrefix) => {
    assertSafeKeySegment(stagingKey);
    return `${buildFolderPrefix(keyPrefix, "staging")}/${stagingKey}`;
};

const toFilesKey = (storageKey, keyPrefix) => {
    assertSafeKeySegment(storageKey);
    return `${buildFolderPrefix(keyPrefix, "files")}/${storageKey}`;
};

const getFilesPrefix = (keyPrefix) => `${buildFolderPrefix(keyPrefix, "files")}/`;

const isNotFoundError = (err) =>
    err?.name === "NotFound" || err?.name === "NoSuchKey" || err?.$metadata?.httpStatusCode === 404;

const isInvalidRangeError = (err) =>
    err?.name === "InvalidRange" || err?.$metadata?.httpStatusCode === 416;

const isPreconditionFailedError = (err) =>
    err?.name === "PreconditionFailed" || err?.$metadata?.httpStatusCode === 412;

const buildStagingChangedError = () =>
    new AppError("Staged file changed during validation; please re-upload.", 409);

const encodeCopySource = (bucket, key) =>
    `${bucket}/${encodeURIComponent(key).replace(/%2F/g, "/")}`;

const streamToBuffer = async (body) => {
    if (!body) return Buffer.alloc(0);
    if (Buffer.isBuffer(body)) return body;
    if (typeof body.transformToByteArray === "function") {
        return Buffer.from(await body.transformToByteArray());
    }
    const chunks = [];
    for await (const chunk of body) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
};

const deleteKeyIgnoringMissing = async (client, bucket, key) => {
    try {
        await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    } catch (err) {
        if (isNotFoundError(err)) return;
        throw err;
    }
};

/**
 * Generates a presigned PUT URL targeting the private S3 `staging/` prefix.
 */
const createPresignedPutUrl = async ({ stagingKey, contentType, contentLength, expiresIn }) => {
    const config = assertS3Config();
    const client = getS3Client(config);
    const command = new PutObjectCommand({
        Bucket: config.bucket,
        Key: toStagingKey(stagingKey, config.keyPrefix),
        ContentType: contentType,
        ContentLength: contentLength,
        ServerSideEncryption: "AES256",
    });
    return getSignedUrl(client, command, { expiresIn });
};

/**
 * Reads metadata for a staged S3 object, returning `null` if it does not exist.
 */
const headStagingObject = async (stagingKey) => {
    const config = assertS3Config();
    const client = getS3Client(config);
    try {
        const res = await client.send(
            new HeadObjectCommand({
                Bucket: config.bucket,
                Key: toStagingKey(stagingKey, config.keyPrefix),
            })
        );
        return {
            size: Number(res.ContentLength),
            contentType: res.ContentType || "",
            etag: res.ETag || "",
        };
    } catch (err) {
        if (isNotFoundError(err)) return null;
        throw err;
    }
};

/**
 * Reads the first `maxBytes` of a staged S3 object for server-side magic-byte inspection.
 */
const readStagingHeadBytes = async (stagingKey, maxBytes = DEFAULT_HEAD_BYTES, expectedEtag = "") => {
    const config = assertS3Config();
    const client = getS3Client(config);
    try {
        const res = await client.send(
            new GetObjectCommand({
                Bucket: config.bucket,
                Key: toStagingKey(stagingKey, config.keyPrefix),
                Range: `bytes=0-${maxBytes - 1}`,
                ...(expectedEtag ? { IfMatch: expectedEtag } : {}),
            })
        );
        return await streamToBuffer(res.Body);
    } catch (err) {
        if (isInvalidRangeError(err)) return Buffer.alloc(0);
        if (isPreconditionFailedError(err)) throw buildStagingChangedError();
        throw err;
    }
};

const cleanupStagingAfterPromote = async ({ client, bucket, sourceKey, stagingKey, storageKey }) => {
    try {
        await deleteKeyIgnoringMissing(client, bucket, sourceKey);
    } catch (err) {
        // Keep the promoted copy intact; S3 lifecycle rules expire leftover staging objects.
        logger.warn("Failed to remove staged S3 object after promotion", {
            stagingKey,
            storageKey,
            error: err?.message,
        });
    }
};

/**
 * Copies a validated staging object into `files/` with canonical Content-Type and AES256,
 * then removes the staging object on a best-effort basis.
 */
const promoteStagedObject = async ({ stagingKey, storageKey, contentType, expectedEtag = "" }) => {
    const config = assertS3Config();
    const client = getS3Client(config);
    const sourceKey = toStagingKey(stagingKey, config.keyPrefix);
    const destKey = toFilesKey(storageKey, config.keyPrefix);

    try {
        await client.send(
            new CopyObjectCommand({
                Bucket: config.bucket,
                CopySource: encodeCopySource(config.bucket, sourceKey),
                Key: destKey,
                MetadataDirective: "REPLACE",
                ContentType: contentType,
                ServerSideEncryption: "AES256",
                ...(expectedEtag ? { CopySourceIfMatch: expectedEtag } : {}),
            })
        );
    } catch (err) {
        if (isPreconditionFailedError(err)) throw buildStagingChangedError();
        throw err;
    }
    await cleanupStagingAfterPromote({
        client,
        bucket: config.bucket,
        sourceKey,
        stagingKey,
        storageKey,
    });
    return destKey;
};

/**
 * Deletes an object under the S3 `staging/` prefix, ignoring missing keys.
 */
const deleteStagingObject = async (stagingKey) => {
    const config = assertS3Config();
    const client = getS3Client(config);
    await deleteKeyIgnoringMissing(client, config.bucket, toStagingKey(stagingKey, config.keyPrefix));
};

/**
 * Deletes an object under the S3 `files/` prefix, ignoring missing keys.
 */
const deleteObject = async (storageKey) => {
    const config = assertS3Config();
    const client = getS3Client(config);
    await deleteKeyIgnoringMissing(client, config.bucket, toFilesKey(storageKey, config.keyPrefix));
};

/**
 * Generates a presigned GET URL with explicit response headers for media delivery.
 */
const getPresignedGetUrl = async ({
    storageKey,
    contentType,
    contentDisposition,
    cacheControl,
    expiresIn,
}) => {
    const config = assertS3Config();
    const client = getS3Client(config);
    const command = new GetObjectCommand({
        Bucket: config.bucket,
        Key: toFilesKey(storageKey, config.keyPrefix),
        ResponseContentType: contentType,
        ResponseContentDisposition: contentDisposition,
        ResponseCacheControl: cacheControl,
    });
    return getSignedUrl(client, command, { expiresIn });
};

/**
 * Opens an S3 `GetObject` stream, forwarding an optional normalized HTTP `Range` header.
 */
const parseIfRangeCondition = (rawIfRange) => {
    const value = String(rawIfRange || "").trim();
    if (!value) return { kind: "none" };
    if (value.startsWith("W/")) return { kind: "full" };
    if (value.startsWith('"')) return { kind: "match", condition: { IfMatch: value } };
    const parsedMs = Date.parse(value);
    if (!Number.isFinite(parsedMs)) return { kind: "full" };
    return { kind: "match", condition: { IfUnmodifiedSince: new Date(parsedMs) } };
};

const formatStreamResponse = (res) => ({
    body: res.Body,
    contentLength: res.ContentLength,
    contentRange: res.ContentRange,
    etag: res.ETag,
    lastModified: res.LastModified,
});

const sendConditionalRangeGet = async ({ client, bucket, key, range, condition }) => {
    try {
        return await client.send(new GetObjectCommand({ Bucket: bucket, Key: key, Range: range, ...condition }));
    } catch (err) {
        if (isPreconditionFailedError(err)) {
            return client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        }
        throw err;
    }
};

const getObjectStream = async ({ storageKey, range, ifRange }) => {
    const config = assertS3Config();
    const client = getS3Client(config);
    const key = toFilesKey(storageKey, config.keyPrefix);
    const parsed = range ? parseIfRangeCondition(ifRange) : { kind: "none" };

    if (parsed.kind === "full") {
        return formatStreamResponse(await client.send(new GetObjectCommand({ Bucket: config.bucket, Key: key })));
    }
    if (parsed.kind === "match") {
        const res = await sendConditionalRangeGet({ client, bucket: config.bucket, key, range, condition: parsed.condition });
        return formatStreamResponse(res);
    }
    const res = await client.send(
        new GetObjectCommand({ Bucket: config.bucket, Key: key, ...(range ? { Range: range } : {}) })
    );
    return formatStreamResponse(res);
};

const toListedFileEntry = (item, prefix) => {
    if (!item?.Key || !item.Key.startsWith(prefix)) return null;
    const relKey = item.Key.slice(prefix.length);
    if (!isSafeSingleSegment(relKey)) return null;
    return {
        key: relKey,
        lastModifiedMs: item.LastModified ? item.LastModified.getTime() : 0,
    };
};

const appendListedPage = (objects, contents, prefix) => {
    for (const item of contents || []) {
        const entry = toListedFileEntry(item, prefix);
        if (entry) objects.push(entry);
    }
};

/**
 * Lists all single-segment objects under the S3 `files/` prefix using ListObjectsV2 pagination.
 */
const listStoredObjects = async ({ maxKeys = DEFAULT_LIST_MAX_KEYS } = {}) => {
    const config = assertS3Config();
    const client = getS3Client(config);
    const prefix = getFilesPrefix(config.keyPrefix);
    const objects = [];
    let continuationToken;

    do {
        const page = await client.send(
            new ListObjectsV2Command({
                Bucket: config.bucket,
                Prefix: prefix,
                MaxKeys: maxKeys,
                ...(continuationToken ? { ContinuationToken: continuationToken } : {}),
            })
        );
        appendListedPage(objects, page.Contents, prefix);
        continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (continuationToken);

    return objects;
};

module.exports = {
    getS3Config,
    assertS3Config,
    createPresignedPutUrl,
    headStagingObject,
    readStagingHeadBytes,
    promoteStagedObject,
    deleteStagingObject,
    deleteObject,
    getPresignedGetUrl,
    getObjectStream,
    listStoredObjects,
    resetClientCache,
};
