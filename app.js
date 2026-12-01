// ==========================================
// SCHEDULE OPTIMIZER - app.js
// ==========================================

let courses = JSON.parse(localStorage.getItem("optimizer_courses")) || [];
let generatedSchedules = [];
let currentScheduleIndex = 0;
let editingCourseId = null;
let autoRegenerate = false; // re-run after course changes once Generate has been used

const COLORS = [
    "#2563eb", "#10b981", "#8b5cf6", "#f59e0b", 
    "#ec4899", "#06b6d4", "#6366f1", "#14b8a6"
];

const START_HOUR = 8;
const END_HOUR = 20;
const HOUR_HEIGHT = 72; // 72px per hour (1.2px per minute)

// DOM Elements
const courseForm = document.getElementById("course-form");
const formModeLabel = document.getElementById("form-mode-label");
const saveCourseBtn = document.getElementById("save-course-btn");
const cancelEditBtn = document.getElementById("cancel-edit-btn");
const sectionsContainer = document.getElementById("sections-container");
const addMeetingBtn = document.getElementById("add-meeting-btn");
const courseList = document.getElementById("course-list");
const clearAllBtn = document.getElementById("clear-all-btn");
const generateBtn = document.getElementById("generate-btn");
const gridBody = document.getElementById("grid-body");
const navControls = document.getElementById("nav-controls");
const scheduleCounter = document.getElementById("schedule-counter");
const prevBtn = document.getElementById("prev-schedule");
const nextBtn = document.getElementById("next-schedule");
const metricsBar = document.getElementById("schedule-metrics");
const formMessage = document.getElementById("form-message");
const resultsMessage = document.getElementById("results-message");

const DAY_PRESETS = { "MWF": ["M", "W", "F"], "T/Th": ["T", "Th"] };

// Initialization
document.addEventListener("DOMContentLoaded", () => {
    renderCourseList();
    renderGrid();
    resetSectionInputs();

    courseList.addEventListener("change", (e) => {
    if (e.target.classList.contains("course-toggle")) {
        const id = parseInt(e.target.dataset.id, 10);
        const course = courses.find(c => c.id === id);
        if (course) {
            course.enabled = e.target.checked;
            saveAndRefresh();
            if (autoRegenerate) generateSchedules();
        }
    }
});
});

// Event Delegation for Dynamic Section Inputs
sectionsContainer.addEventListener("input", (e) => {
    if (e.target.classList.contains("start-time") || e.target.classList.contains("duration-select")) {
        const group = e.target.closest(".section-input-group");
        if (group) updateEndTime(group);
    }
});

// Day shortcuts and section removal
sectionsContainer.addEventListener("click", (e) => {
    const group = e.target.closest(".section-input-group");
    if (!group) return;

    if (e.target.classList.contains("remove-section-btn")) {
        group.remove();
        hideMessage(formMessage);
    } else if (e.target.classList.contains("day-preset")) {
        selectDayPreset(group, e.target.dataset.preset);
    }
});

// Add Section Row, starting at the next hour slot after the last section
addMeetingBtn.addEventListener("click", () => {
    const groups = sectionsContainer.querySelectorAll(".section-input-group");
    const group = createSectionRow(getNextSectionDefaults(groups[groups.length - 1]));
    sectionsContainer.appendChild(group);
});

// Cancel Edit Mode
cancelEditBtn.addEventListener("click", exitEditMode);

// Handle Course Form Submission (Create or Update)
courseForm.addEventListener("submit", (e) => {
    e.preventDefault();
    hideMessage(formMessage);
    const name = document.getElementById("course-name").value.trim();
    const sectionGroups = sectionsContainer.querySelectorAll(".section-input-group");
    
    const sections = [];
    const skipped = [];
    sectionGroups.forEach((group, idx) => {
        const secName = group.querySelector(".section-name").value.trim() || `Sec ${idx + 1}`;
        const days = Array.from(group.querySelectorAll(".day-picker input:checked")).map(cb => cb.value);
        const startTime = group.querySelector(".start-time").value;
        const duration = parseInt(group.querySelector(".duration-select").value, 10);

        if (days.length > 0 && startTime) {
            const startMinutes = timeToMinutes(startTime);
            const endMinutes = startMinutes + duration;
            sections.push({
                id: `${Date.now()}-${idx}`,
                name: secName,
                days,
                startTime,
                duration,
                endTime: minutesToTimeStr(endMinutes),
                startMinutes,
                endMinutes
            });
        } else {
            skipped.push(secName);
        }
    });

    if (sections.length === 0) {
        showMessage(formMessage, "Please select at least one day and a start time for a section.");
        return;
    }

    if (skipped.length > 0 && !confirm(
        `These sections are missing days or a start time and will not be saved: ${skipped.join(", ")}\n\nSave anyway?`
    )) {
        return;
    }

    if (editingCourseId !== null) {
        const idx = courses.findIndex(c => c.id === editingCourseId);
        if (idx !== -1) {
            courses[idx] = { ...courses[idx], name, sections };
        }
        exitEditMode();
    } else {
        courses.push({
            id: Date.now(),
            name,
            sections,
            enabled: true, // default to included in generation
            color: COLORS[courses.length % COLORS.length]
        });
        courseForm.reset();
        resetSectionInputs();
    }

    saveAndRefresh();
    if (autoRegenerate) generateSchedules();
});

// Clear All Courses
clearAllBtn.addEventListener("click", () => {
    if (courses.length === 0 || confirm("Are you sure you want to clear all saved courses?")) {
        courses = [];
        autoRegenerate = false;
        exitEditMode();
        saveAndRefresh();
        clearResults();
    }
});

generateBtn.addEventListener("click", generateSchedules);

prevBtn.addEventListener("click", () => {
    if (currentScheduleIndex > 0) {
        currentScheduleIndex--;
        displaySchedule(currentScheduleIndex);
    }
});

nextBtn.addEventListener("click", () => {
    if (currentScheduleIndex < generatedSchedules.length - 1) {
        currentScheduleIndex++;
        displaySchedule(currentScheduleIndex);
    }
});

// ==========================================
// COURSE EDITING & FORM HELPERS
// ==========================================

function createSectionRow(data = null) {
    const div = document.createElement("div");
    div.className = "section-input-group";
    const secName = data ? data.name : "";
    const startTime = data ? data.startTime : "08:00";
    const duration = data ? (data.duration || (data.endMinutes - data.startMinutes)) : 50;
    const selectedDays = data && data.days ? data.days : [];
    const preset = getDayPreset(selectedDays);

    div.innerHTML = `
        <div class="section-header">
            <input type="text" class="section-name" placeholder="Section (e.g. A or Lab 1)" value="${secName}">
            <button type="button" class="remove-section-btn" title="Remove section" aria-label="Remove section">&times;</button>
        </div>
        <div class="day-presets">
            ${[...Object.keys(DAY_PRESETS), "Custom"].map(p => `
                <button type="button" class="day-preset ${preset === p ? "active" : ""}" data-preset="${p}" aria-pressed="${preset === p}">${p}</button>
            `).join("")}
        </div>
        <div class="day-picker ${preset === "Custom" ? "" : "hidden"}">
            ${["M", "T", "W", "Th", "F"].map(d => `
                <label><input type="checkbox" value="${d}" ${selectedDays.includes(d) ? "checked" : ""}> ${d}</label>
            `).join("")}
        </div>
        <div class="time-picker">
            <input type="time" class="start-time" step="900" value="${startTime}" required>
            <select class="duration-select">
                <option value="50" ${duration === 50 ? "selected" : ""}>50 min</option>
                <option value="75" ${duration === 75 ? "selected" : ""}>1 hr 15 min</option>
                <option value="110" ${duration === 110 ? "selected" : ""}>1 hr 50 min</option>
            </select>
            <span class="end-time-badge"></span>
        </div>
    `;
    updateEndTime(div);
    return div;
}

// Which shortcut matches these days (null when none are selected)
function getDayPreset(days) {
    if (days.length === 0) return null;
    const match = Object.keys(DAY_PRESETS).find(key => DAY_PRESETS[key].join() === days.join());
    return match || "Custom";
}

function selectDayPreset(group, preset) {
    group.querySelectorAll(".day-preset").forEach(btn => {
        const isActive = btn.dataset.preset === preset;
        btn.classList.toggle("active", isActive);
        btn.setAttribute("aria-pressed", isActive);
    });

    // "Custom" keeps the current checks and reveals the individual days
    if (DAY_PRESETS[preset]) {
        group.querySelectorAll(".day-picker input").forEach(cb => {
            cb.checked = DAY_PRESETS[preset].includes(cb.value);
        });
    }
    group.querySelector(".day-picker").classList.toggle("hidden", preset !== "Custom");
}

// Same length as the previous section, starting the next whole hour slot after it
function getNextSectionDefaults(previous) {
    if (!previous) return null;
    const startTime = previous.querySelector(".start-time").value;
    const duration = parseInt(previous.querySelector(".duration-select").value, 10);
    if (!startTime) return null;

    const nextStart = timeToMinutes(startTime) + Math.ceil(duration / 60) * 60;
    return {
        name: "",
        days: [],
        startTime: nextStart < 24 * 60 ? minutesToTimeStr(nextStart) : startTime,
        duration
    };
}

function showMessage(element, text, details = []) {
    element.textContent = text;
    if (details.length > 0) {
        const list = document.createElement("ul");
        details.forEach(detail => {
            const item = document.createElement("li");
            item.textContent = detail;
            list.appendChild(item);
        });
        element.appendChild(list);
    }
    element.classList.remove("hidden");
    element.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function hideMessage(element) {
    element.classList.add("hidden");
}

window.editCourse = function(id) {
    const course = courses.find(c => c.id === id);
    if (!course) return;
    hideMessage(formMessage);

    editingCourseId = id;
    document.getElementById("course-name").value = course.name;
    formModeLabel.textContent = `Editing: ${course.name}`;
    saveCourseBtn.textContent = "Update Course";
    cancelEditBtn.classList.remove("hidden");

    sectionsContainer.innerHTML = `<label>Section Options</label>`;
    course.sections.forEach(sec => {
        sectionsContainer.appendChild(createSectionRow(sec));
    });

    courseForm.scrollIntoView({ behavior: "smooth", block: "nearest" });
};

function exitEditMode() {
    hideMessage(formMessage);
    editingCourseId = null;
    formModeLabel.textContent = "Course Name / Code";
    saveCourseBtn.textContent = "Save Course";
    cancelEditBtn.classList.add("hidden");
    courseForm.reset();
    resetSectionInputs();
}

function resetSectionInputs() {
    sectionsContainer.innerHTML = `<label>Section Options</label>`;
    sectionsContainer.appendChild(createSectionRow());
}

function timeToMinutes(timeStr) {
    const [h, m] = timeStr.split(":").map(Number);
    return h * 60 + m;
}

function minutesToTimeStr(mins) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function formatDisplayTime(mins) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    const period = h >= 12 ? "PM" : "AM";
    const displayH = h % 12 === 0 ? 12 : h % 12;
    return `${displayH}:${m < 10 ? "0" : ""}${m} ${period}`;
}

function updateEndTime(group) {
    const startTimeInput = group.querySelector(".start-time");
    const durationSelect = group.querySelector(".duration-select");
    const endBadge = group.querySelector(".end-time-badge");

    if (startTimeInput.value && durationSelect.value) {
        const startMins = timeToMinutes(startTimeInput.value);
        const endMins = startMins + parseInt(durationSelect.value, 10);
        endBadge.textContent = formatDisplayTime(endMins);
    } else {
        endBadge.textContent = "--:--";
    }
}

function saveAndRefresh() {
    localStorage.setItem("optimizer_courses", JSON.stringify(courses));
    renderCourseList();
}

function renderCourseList() {
    courseList.innerHTML = "";
    if (courses.length === 0) {
        courseList.innerHTML = `<li class="course-item" style="justify-content:center; color: var(--text-muted); font-size: 0.85rem;">No courses added yet.</li>`;
        return;
    }
    courses.forEach(course => {
        const isEnabled = course.enabled !== false;
        const li = document.createElement("li");
        li.className = "course-item";
        li.innerHTML = `
            <span class="course-item-info">
                <input type="checkbox" class="course-toggle" data-id="${course.id}" ${isEnabled ? "checked" : ""} title="Include in schedule generation">
                <span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${course.color};flex-shrink:0;"></span>
                <strong>${course.name}</strong> (${course.sections.length} opt${course.sections.length > 1 ? 's' : ''})
            </span>
            <div class="course-actions">
                <button type="button" class="edit-btn" onclick="editCourse(${course.id})">Edit</button>
                <button type="button" class="delete-btn" onclick="deleteCourse(${course.id})">&times;</button>
            </div>
        `;
        courseList.appendChild(li);
    });
}

window.deleteCourse = function(id) {
    if (editingCourseId === id) exitEditMode();
    courses = courses.filter(c => c.id !== id);
    saveAndRefresh();
    autoRegenerate = false;
    clearResults();
};

// ==========================================
// BRANCH-AND-BOUND OPTIMIZATION ENGINE
// ==========================================

function clearResults() {
    generatedSchedules = [];
    currentScheduleIndex = 0;
    hideMessage(resultsMessage);
    renderGrid();
    navControls.classList.add("hidden");
    metricsBar.classList.add("hidden");
}

function generateSchedules() {
    autoRegenerate = true;
    const activeCourses = courses.filter(c => c.enabled !== false);
    
    if (activeCourses.length === 0) {
        clearResults();
        showMessage(resultsMessage, "Please enable at least one course to generate schedules.");
        return;
    }

    const orderedCourses = [...activeCourses].sort((a, b) => a.sections.length - b.sections.length);
    const validSchedules = [];

    function search(courseIndex, currentSchedule) {
        if (courseIndex === orderedCourses.length) {
            validSchedules.push([...currentSchedule]);
            return;
        }

        const course = orderedCourses[courseIndex];
        for (const section of course.sections) {
            if (!hasConflict(section, currentSchedule)) {
                currentSchedule.push({ 
                    courseName: course.name, 
                    color: course.color, 
                    ...section 
                });
                search(courseIndex + 1, currentSchedule);
                currentSchedule.pop();
            }
        }
    }

    search(0, []);

    if (validSchedules.length === 0) {
        clearResults();
        showMessage(
            resultsMessage,
            "No schedule is possible without time overlaps.",
            findCourseConflicts(activeCourses)
        );
        return;
    }

    // Read new constraint inputs
    const maxDailyHoursInput = document.getElementById("max-daily-hours").value;
    const maxDailyMinutes = maxDailyHoursInput ? parseFloat(maxDailyHoursInput) * 60 : null;

    const maxConsecutiveHoursInput = document.getElementById("max-consecutive-hours").value;
    const maxConsecutiveMinutesLimit = maxConsecutiveHoursInput ? parseFloat(maxConsecutiveHoursInput) * 60 : null;

    const mustStartAfterInput = document.getElementById("must-start-after").value;
    const minStartMinutes = mustStartAfterInput ? timeToMinutes(mustStartAfterInput) : null;

    const mustFinishByInput = document.getElementById("must-finish-by").value;
    const maxEndMinutes = mustFinishByInput ? timeToMinutes(mustFinishByInput) : null;

    const weightGap = parseFloat(document.getElementById("weight-gap").value);
    const weightSpan = parseFloat(document.getElementById("weight-span").value);
    const weightDaysOff = parseFloat(document.getElementById("weight-days-off").value);
    const timePref = document.getElementById("pref-time").value;

    // Each active limit, with a test for whether a schedule breaks it
    const limits = [
        minStartMinutes !== null && {
            label: `Must Start After (${formatDisplayTime(minStartMinutes)})`,
            breaks: sched => sched.some(s => s.startMinutes < minStartMinutes)
        },
        maxEndMinutes !== null && {
            label: `Must Finish By (${formatDisplayTime(maxEndMinutes)})`,
            breaks: sched => sched.some(s => s.endMinutes > maxEndMinutes)
        },
        maxDailyMinutes !== null && {
            label: `Max Hours at School / Day (${maxDailyHoursInput})`,
            breaks: (sched, metrics) => metrics.maxDailySpanMinutes > maxDailyMinutes
        },
        maxConsecutiveMinutesLimit !== null && {
            label: `Max Class Hours in a Row (${maxConsecutiveHoursInput})`,
            breaks: (sched, metrics) => metrics.maxConsecutiveMinutes > maxConsecutiveMinutesLimit
        }
    ].filter(Boolean);

    const evaluated = [];
    const rejected = []; // limits broken by each rejected schedule
    validSchedules.forEach(sched => {
        const metrics = getScheduleMetrics(sched);
        const broken = limits.filter(limit => limit.breaks(sched, metrics));

        if (broken.length > 0) {
            rejected.push(broken);
        } else {
            evaluated.push({ schedule: sched, metrics });
        }
    });

    if (evaluated.length === 0) {
        clearResults();
        showMessage(
            resultsMessage,
            `Your limits ruled out every schedule (${rejected.length} without overlaps).`,
            describeLimits(limits, rejected)
        );
        return;
    }

    hideMessage(resultsMessage);

    const maxGap = Math.max(1, ...evaluated.map(e => e.metrics.totalGapMinutes));
    const maxSpan = Math.max(1, ...evaluated.map(e => e.metrics.totalSpanMinutes));

    evaluated.forEach(item => {
        item.score = calculateNormalizedScore(
            item.metrics, maxGap, maxSpan, weightGap, weightSpan, weightDaysOff, timePref
        );
    });

    evaluated.sort((a, b) => b.score - a.score);
    generatedSchedules = evaluated;
    currentScheduleIndex = 0;

    navControls.classList.remove("hidden");
    metricsBar.classList.remove("hidden");
    displaySchedule(0);
}

// One line per limit that rejected something, plus what to do about it
function describeLimits(limits, rejected) {
    const lines = [];
    let anySingleFix = false;

    limits.forEach(limit => {
        const count = rejected.filter(broken => broken.includes(limit)).length;
        if (count === 0) return;

        const onlyThis = rejected.filter(broken => broken.length === 1 && broken[0] === limit).length;
        let line = `${limit.label} ruled out ${count === rejected.length ? "all" : count} of ${rejected.length}.`;
        if (onlyThis > 0) {
            anySingleFix = true;
            line += ` Loosening only this limit could allow up to ${onlyThis}.`;
        }
        lines.push(line);
    });

    if (!anySingleFix) {
        lines.push("Changing one limit is not enough. Loosen two or more.");
    }
    return lines;
}

// Pairs of courses where every section of one overlaps every section of the other
function findCourseConflicts(activeCourses) {
    const lines = [];
    activeCourses.forEach((a, i) => {
        activeCourses.slice(i + 1).forEach(b => {
            if (a.sections.every(sec => b.sections.every(other => hasConflict(sec, [other])))) {
                lines.push(`${a.name} and ${b.name} always overlap.`);
            }
        });
    });
    return lines.length > 0 ? lines : ["The conflict involves three or more courses. Try unchecking one."];
}

function hasConflict(newSec, currentSched) {
    for (const item of currentSched) {
        for (const day of newSec.days) {
            if (item.days.includes(day)) {
                if (newSec.startMinutes < item.endMinutes && newSec.endMinutes > item.startMinutes) {
                    return true;
                }
            }
        }
    }
    return false;
}

function getScheduleMetrics(sched) {
    const days = ["M", "T", "W", "Th", "F"];
    let totalGapMinutes = 0;
    let totalSpanMinutes = 0;
    let maxDailySpanMinutes = 0;
    let maxConsecutiveMinutes = 0;
    let totalStartMinutes = 0;
    let classCount = 0;
    let freeDays = 0;

    days.forEach(day => {
        const dayClasses = sched.filter(s => s.days.includes(day))
                                .sort((a, b) => a.startMinutes - b.startMinutes);
        if (dayClasses.length === 0) {
            freeDays++;
        } else {
            const firstStart = dayClasses[0].startMinutes;
            const lastEnd = dayClasses[dayClasses.length - 1].endMinutes;
            const daySpan = lastEnd - firstStart;

            totalSpanMinutes += daySpan;
            if (daySpan > maxDailySpanMinutes) {
                maxDailySpanMinutes = daySpan;
            }

            // Time in a row: gaps under 30 mins don't break a block and count toward it
            let blockStart = firstStart;
            dayClasses.forEach((c, idx) => {
                if (idx > 0 && c.startMinutes - dayClasses[idx - 1].endMinutes >= 30) {
                    blockStart = c.startMinutes;
                }
                maxConsecutiveMinutes = Math.max(maxConsecutiveMinutes, c.endMinutes - blockStart);
            });

            for (let i = 0; i < dayClasses.length - 1; i++) {
                const gap = dayClasses[i + 1].startMinutes - dayClasses[i].endMinutes;
                if (gap > 0) totalGapMinutes += gap;
            }

            dayClasses.forEach(c => {
                totalStartMinutes += c.startMinutes;
                classCount++;
            });
        }
    });

    return {
        totalGapMinutes,
        totalSpanMinutes,
        maxDailySpanMinutes,
        maxConsecutiveMinutes,
        freeDays,
        avgStartMinutes: classCount > 0 ? totalStartMinutes / classCount : 0
    };
}

function calculateNormalizedScore(metrics, maxGap, maxSpan, weightGap, weightSpan, weightDaysOff, timePref) {
    let score = 0;

    // 0 to 100 normalized sub-scores
    const gapScore = (1 - metrics.totalGapMinutes / maxGap) * 100;
    const spanScore = (1 - metrics.totalSpanMinutes / maxSpan) * 100;
    const freeDayScore = (metrics.freeDays / 5) * 100;

    score += gapScore * weightGap;
    score += spanScore * weightSpan;
    score += freeDayScore * weightDaysOff;

    if (timePref === "early") {
        // Peak bonus for 8:00 AM (480m), tapering toward 5:00 PM (1020m)
        const earlyScore = Math.max(0, (1020 - metrics.avgStartMinutes) / 540) * 100;
        score += earlyScore * 6;
    } else if (timePref === "late") {
        // Peak bonus for later start times
        const lateScore = Math.max(0, (metrics.avgStartMinutes - 480) / 540) * 100;
        score += lateScore * 6;
    }

    return score;
}

// ==========================================
// RENDERING FUNCTIONS
// ==========================================

// Draws the weekly grid, widening it past the default hours if a class needs it
function renderGrid(schedule = []) {
    gridBody.innerHTML = "";

    const startHour = Math.min(START_HOUR, ...schedule.map(s => Math.floor(s.startMinutes / 60)));
    const endHour = Math.max(END_HOUR, ...schedule.map(s => Math.ceil(s.endMinutes / 60)));
    
    const timeCol = document.createElement("div");
    timeCol.className = "time-column";
    for (let h = startHour; h < endHour; h++) {
        const label = document.createElement("div");
        label.className = "time-slot-label";
        label.textContent = `${h % 12 === 0 ? 12 : h % 12} ${h % 24 >= 12 ? 'PM' : 'AM'}`;
        timeCol.appendChild(label);
    }
    gridBody.appendChild(timeCol);

    const days = ["M", "T", "W", "Th", "F"];
    const pxPerMinute = HOUR_HEIGHT / 60;

    days.forEach((day, dayIdx) => {
        const dayCol = document.createElement("div");
        dayCol.className = "day-column";
        dayCol.style.gridColumn = `${dayIdx + 2}`;
        dayCol.style.height = `${(endHour - startHour) * HOUR_HEIGHT}px`;

        const dayClasses = schedule.filter(s => s.days.includes(day));
        dayClasses.forEach(item => {
            const block = document.createElement("div");
            block.className = "class-block";
            block.style.backgroundColor = item.color;

            const topPx = (item.startMinutes - (startHour * 60)) * pxPerMinute;
            const heightPx = (item.endMinutes - item.startMinutes) * pxPerMinute;

            block.style.top = `${topPx}px`;
            block.style.height = `${Math.max(heightPx, 36)}px`;
            block.innerHTML = `<strong>${item.courseName}</strong> · ${item.name}<br>${formatDisplayTime(item.startMinutes)} - ${formatDisplayTime(item.endMinutes)}`;

            dayCol.appendChild(block);
        });

        gridBody.appendChild(dayCol);
    });
}

function displaySchedule(index) {
    if (!generatedSchedules[index]) return;
    
    const { schedule, metrics } = generatedSchedules[index];
    scheduleCounter.textContent = `Schedule ${index + 1} of ${generatedSchedules.length}`;
    
    const totalGapHours = (metrics.totalGapMinutes / 60).toFixed(1);
    const maxConsecutiveHours = (metrics.maxConsecutiveMinutes / 60).toFixed(1);
    metricsBar.textContent = `Gaps: ${totalGapHours} hrs | Max in Row: ${maxConsecutiveHours} hrs | Free Days: ${metrics.freeDays}`;
    renderGrid(schedule);
}