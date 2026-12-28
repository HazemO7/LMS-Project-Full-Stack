function handler(event) {
    var request = event.request;
    var uri = request.uri;
    // Leave exact /api or /api/* paths unmodified
    if (uri === '/api' || uri.indexOf('/api/') === 0) {
        return request;
    }
    var isStaticAsset = /\.(js|mjs|css|svg|png|jpe?g|webp|ico|woff2?|ttf|json|map|txt|xml)$/i.test(uri);
    if (!isStaticAsset) {
        request.uri = '/index.html';
    }
    return request;
}
