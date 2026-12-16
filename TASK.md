# Same Task, Different UX

**Lead Developer Academy – UI/UX Design Session**

How design decisions shape usability – a comparison using time tracking.

| | |
|---|---|
| **Session date** | December 17, 09:00 |
| **Submission deadline** | December 16, 17:00 |
| **Expected effort** | approx. 2-4 hours |
| **Starting point** | MUI CRUD Dashboard template (optional): https://github.com/R4ffi/lda-ux |

---

## 1. The Idea

Everyone solves **the same task**. There is no single right solution: what matters are the decisions you make and why you make them. In the session, we compare the solutions side by side and learn from the differences.

> **Only the user experience counts.**
> Code quality, architecture and tests are **not** evaluated. Use **as much AI as possible**: let it write all of the code so you can spend your time on design decisions.

---

## 2. The User: Meet Lisa

Lisa is a consultant. In a typical week she works on **3–6 projects**.

- She usually logs her hours on **Friday afternoon, for the whole week**, mostly on her laptop.
- Sometimes she logs time **on her phone**, right after a customer meeting.
- She **hates time tracking**. She wants to finish it as quickly as possible and get back to real work.
- She makes mistakes: wrong project, wrong day, wrong number of hours. Fixing them must be easy.

---

## 3. The Task

**Design and build a web app that lets Lisa log, correct and review her working time.**

### Must-haves

Every solution must cover these, so that the solutions can be compared:

1. **Log time:** date, project, activity, hours and an optional comment
2. **Edit and delete** existing entries
3. **Week status:** Lisa can see her logged hours against a normal working day of **8.4 hours** (Monday–Friday), including how many hours are below or above that reference. This is a reference, not an exact requirement or a cap; Lisa may log less or more.
4. **Validation**
   - Each entry must be greater than 0 hours.
   - The combined total must not exceed 24 hours per calendar day.
   - Only **active** projects can be selected when creating an entry or changing its project. Existing entries on inactive projects remain visible and can be corrected to an active project or deleted.
5. **States:** loading, empty and error states are handled
6. **Desktop and mobile:** the app is usable on a laptop and on a phone

### Deliberately left open

**These decisions are up to you:**

- How Lisa interacts with the app (form, grid, calendar, timer, free text, suggestions, …)
- Navigation and page structure
- Layout and visual design
- What is different on mobile compared to desktop
- What is important to Lisa – and what you deliberately leave out

---

## 4. Rules

| Rule | Details |
|---|---|
| **Use the template (optional)** | You may start from the MUI CRUD Dashboard template or build your own UI. If you use the template, you may keep, change or replace anything in it. The sample "Employees" pages can be removed. |
| **Maximum AI** | Vibe-code as much as possible. |
| **Code quality is irrelevant** | Nobody will look at your code. |
| **Stay with MUI** | Use MUI components (including MUI X, e.g. Date Pickers, Data Grid). Avoid additional UI libraries, so that differences come from design decisions, not from the choice of library. |
| **No backend** | Use mock data and keep it in memory or local storage. |
| **API behaviour** | Realistic API behaviour is not required. Do not simulate network delays or API failures. Handle errors that can occur with local data storage; no error toggle is required. |
| **Shared test data** | Use the seed data in section 5, so that everyone works with the same data. |

---

## 5. Seed Data

### Projects

| Project | Customer | Status |
|---|---|---|
| Alpha – Intranet Relaunch | Contoso AG | active |
| Beta – CRM Integration | Fabrikam Ltd | active |
| Gamma – Cloud Migration | Northwind | active |
| Delta – Data Platform | Tailwind Traders | active |
| Internal – Training | isolutions | active |
| Internal – Administration | isolutions | active |
| Omega – Legacy Support | Adventure Works | **inactive** |

### Activities

Development · Meeting · Consulting · Requirements Engineering · Testing · Project Management · Travel

### Existing time entries

- **Last 3 weeks:** completely filled in (8.4 h per working day, spread across 2–4 projects per day)
- **Current week:** partly filled in. Monday has 8.4 hours. Tuesday has 4 correctly booked hours plus a separate 6-hour booking on *Omega* (10 hours total); Wednesday to Friday are empty.
- **One deliberate mistake:** the 6-hour Tuesday booking is assigned to the inactive project *Omega* instead of *Beta*.

---

## 6. Deliverables

Submit by the deadline:

1. **Link to your running app.** Any static hosting is fine. Alternatively, a public repository that runs with `npm install && npm run dev`.

---

## 7. Session Format

| Part | Duration | What happens |
|---|---|---|
| **Live test** | approx. 5 min per solution | **Another participant**, who has never seen your app, completes the test scenarios (section 8) on it. The author stays silent. We measure time and count clicks. |
| **Presentation** | 5–8 min per solution | Main design decision, what you deliberately left out, AI reflection |
| **Scoring** | during the session | Everyone scores every solution except their own (section 9) |
| **Joint review** | 15 min | All solutions with keyboard only and on a phone |
| **Wrap-up** | 15 min | Which patterns and rules do we adopt as a team? |

---

## 8. Test Scenarios

These scenarios are public. Design for them, but remember: the tester has never seen your app.

| # | Scenario | Device |
|---|---|---|
| **S1** | Log **2.5 hours** for **yesterday** on project **Alpha**, activity **Meeting**, comment "Sprint review". | Desktop |
| **S2** | **Complete the current week** by bringing every working day to at least 8.4 hours in total. More than 8.4 hours is allowed. Distribute the hours across any active projects. | Desktop |
| **S3** | **Fix the mistake** on Tuesday: the 6 hours on *Omega* belong to project **Beta**. | Desktop |
| **S4** | You just finished a customer meeting. Log **1 hour today** on project **Gamma**, activity **Consulting**. | Phone |
| **S5** | Find out **how many hours are still missing** this week. | Phone |

For each scenario we record **time**, **number of clicks or taps** and whether the tester **succeeded without help**.

---

## 9. Evaluation Criteria

Rate each category from **1 to 5**. All three categories have equal weight.

| # | Category | Weight | What we look at |
|---|---|---|---|
| 1 | **Task flow & clarity** | ⅓ | Can a first-time user complete S1–S4 quickly and without help? Are the next steps obvious? |
| 2 | **Weekly overview & feedback** | ⅓ | Can the user see the week's progress and missing hours at a glance (S5)? Are important states and results clear? |
| 3 | **Recovery & inclusive experience** | ⅓ | Are mistakes easy to fix (S3)? Is the app usable on a phone and with a keyboard, with clear visual hierarchy and contrast? |

### Scoring scale

| Score | Meaning |
|---|---|
| **5** | Excellent – I want this in our projects |
| **4** | Good – works smoothly, small things to improve |
| **3** | OK – does the job, but with friction |
| **2** | Weak – noticeable problems that slow the user down |
| **1** | Not working – the task could not be completed |

### Calculation

Total = Sum of the three category scores.

### Who scores

Everyone scores every solution except their own. The final score per solution is the average of all scores.

> The score is a tool for discussion, not a ranking of people. The most interesting part is **why** a solution scores high or low on a criterion.

---

## 10. Hints

- **Prompt for UX, not just for features.** Without guidance, AI tends to produce a generic CRUD table with a form dialog. That is a valid solution, but rarely the best one for Lisa.
- **Mention the states in your prompts**, for example: "Handle loading, empty and error states", "Keep the user's input when saving fails", "Fully keyboard accessible, WCAG 2.2 AA".
- **Test your app the way Lisa uses it:** fill in a whole week, then log one entry on your phone.
- **Leave things out on purpose.** Leaving something out is also a design decision, and you can explain it in your presentation.

Have fun – and surprise us! 🚀
