import { Schema, model } from 'mongoose';
import { CASE_INSENSITIVE } from './constants.js';

const semesterSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    startDate: { type: Date, default: null },
    endDate: { type: Date, default: null },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true },
);

semesterSchema.pre('validate', function () {
  if (this.startDate && this.endDate && this.endDate < this.startDate) {
    this.invalidate('endDate', 'End date must be on or after the start date.');
  }
});

semesterSchema.index({ userId: 1, name: 1 }, { unique: true, collation: CASE_INSENSITIVE });

export const Semester = model('Semester', semesterSchema);
