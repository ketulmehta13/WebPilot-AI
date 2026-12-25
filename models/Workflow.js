import { defineModel, ownedBy, Schema } from "./define.js";

const variable = new Schema(
  {
    name: { type: String, required: true, match: /^[a-z][a-z0-9_]{0,39}$/ },
    label: { type: String, required: true, maxlength: 80 },
    defaultValue: { type: String, maxlength: 500, default: "" },
  },
  { _id: false },
);

const schedule = new Schema(
  {
    days: { type: [Number], required: true }, // 0 is Sunday
    time: { type: String, required: true },
    timezone: { type: String, required: true },
    variables: { type: Schema.Types.Mixed, default: {} },
    nextRunAt: { type: Date, required: true },
    checkAt: { type: Date, required: true }, // when the scheduler looks at it next: later than nextRunAt while retrying
    lastError: { type: String, default: null },
  },
  { _id: false, minimize: false },
);

const schema = new Schema(
  {
    user: ownedBy,
    name: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, maxlength: 500, default: "" },
    promptTemplate: { type: String, required: true, maxlength: 4000 },
    startUrl: { type: String, maxlength: 2000, default: null },
    allowedDomains: { type: [String], default: [] },
    variables: { type: [variable], default: [], validate: (v) => v.length <= 10 },
    schedule: { type: schedule, default: null },
    runCount: { type: Number, default: 0 },
    lastRunAt: { type: Date, default: null },
  },
  { timestamps: true },
);

schema.index({ user: 1, updatedAt: -1 });
schema.index({ "schedule.checkAt": 1 });

export default defineModel("Workflow", schema);
