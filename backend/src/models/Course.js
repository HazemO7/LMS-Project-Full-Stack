const mongoose = require("mongoose");


const courseSchema = new mongoose.Schema(
    {
        modules: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: "Module"
            }
        ],

        title: {
            type: String,
            required: true,
        },
        description: {
            type: String,
            required: true,
        },
        instructor: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
        },
        status: {
            type: String,
            required: true,
            enum: ["draft", "published", "archived"],
            default: "published",
            index: true,
        },
        thumbnail: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "FileAsset",
            default: null,
        },
    },
    { timestamps: true });


const Course = mongoose.model("Course", courseSchema);
module.exports = Course;

