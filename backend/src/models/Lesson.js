/**
 * @file Mongoose model for course lessons, video sources, attachments, and validated external links.
 */
const mongoose = require('mongoose');
const { isHttpOrHttpsUrl } = require('../utils/urlValidator');

// Embedded subdocument schema without individual `_id`s; rejects non-http(s) URLs.
const externalLinkSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true,
    maxlength: 200
  },
  url: {
    type: String,
    required: true,
    trim: true,
    validate: {
      validator: isHttpOrHttpsUrl,
      message: 'External link URL must use http or https protocol'
    }
  }
}, { _id: false });

/**
 * Schema representing a lesson belonging to a module, supporting external or uploaded video media.
 */
const lessonSchema = new mongoose.Schema({
  module: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Module',
    default: null
  },
  order: {
    type: Number,
    default: 0
  },
  title: {
    type: String,
    required: true
  },
  description: {
    type: String,
    required: true
  },
  content: {
    type: String,
    required: true
  },
  videoSourceType: {
    type: String,
    enum: ['none', 'external_url', 'uploaded_video'],
    default: 'external_url'
  },
  videoUrl: {
    type: String,
    required: false
  },
  videoFile: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'FileAsset',
    default: null
  },
  attachments: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'FileAsset'
  }],
  externalLinks: [externalLinkSchema]
}, { timestamps: true });

/**
 * Mongoose model for `Lesson` documents.
 */
const Lesson = mongoose.model('Lesson', lessonSchema);

module.exports = Lesson;
