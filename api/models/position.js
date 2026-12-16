import mongoose from "mongoose";

function coordinate(axis) {
  const label = axis.toUpperCase();
  return {
    type: Number,
    required: [true, `${label} is required`],
    cast: `${label} must be a number`,
    min: [0, `${label} must be between 0 and 100`],
    max: [100, `${label} must be between 0 and 100`],
  };
}

/**
 * A point on a floor plan: percentages (0-100) of the plan's width (x) and
 * height (y), from the top-left corner. Shared by spots and guesses.
 */
export const positionSchema = new mongoose.Schema(
  { x: coordinate("x"), y: coordinate("y") },
  { _id: false },
);
