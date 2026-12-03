const mongoose = require('mongoose');

const isHttpOrHttpsUrl = (value) => {
  if (typeof value !== 'string') return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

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

const Lesson = mongoose.model('Lesson', lessonSchema);

module.exports = Lesson;
