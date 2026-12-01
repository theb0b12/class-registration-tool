# Schedule Optimizer

A client-side web application for building and ranking conflict-free university class schedules using vanilla HTML, CSS, and JavaScript. All course data persists locally in the browser via `localStorage`.

## Features

* **Course & Section Management:** Add, edit, toggle, or delete courses with multiple meeting options across Monday–Friday (MWF, T/Th, or custom days), with each new section pre-filled to the next hour slot, supporting 50-minute, 75-minute, and 2-hour durations with automatic end-time calculation.
* **Branch-and-Bound Schedule Solver:** Generates all valid, non-overlapping weekly schedule combinations from enabled courses.
* **Customizable Constraints & Scoring:** Filter schedules by maximum daily hours, maximum consecutive class hours, and start/end time bounds (with on-page messages explaining which limits ruled out every schedule), then rank results using weighted priorities for minimizing gaps, minimizing day length, maximizing free days off, and early/late time preferences.
* **Interactive Weekly Grid:** Step through ranked schedules in a visual calendar (8:00 AM–8:00 PM, expanding to fit earlier or later classes) displaying color-coded class blocks alongside total gap hours, longest consecutive block, and free day metrics.

## Usage

Open [the website](https://theb0b12.github.io/class-registration-tool/) to test it for yourself!
