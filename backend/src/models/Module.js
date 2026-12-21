/**
 * @file Mongoose model for course modules grouping ordered lessons.
 */
const mongoose = require('mongoose');

/**
 * Schema representing a module inside a course.
 * Retains singular field name `lesson` for legacy document/API compatibility.
 */
const moduleSchema = new mongoose.Schema({
  course: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Course",
    default: null
  },
  order: {
    type: Number,
    default: 0
  },
  lesson: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: "Lesson"
  }],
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
  }
},{timestamps: true});



/**
 * Mongoose model for `Module` documents.
 */
const Module = mongoose.model('Module', moduleSchema);

module.exports = Module;
