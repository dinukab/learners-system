# Test guide: Driving School system

A step-by-step script for testing every part of the system, in the order a real school uses it. Work through it top to bottom: later sections use the learner, instructor and vehicle you create in earlier ones.

Tick each box as you go. When something goes wrong, note it using the [bug report format](#reporting-a-problem) at the end.

---

## 0. Before you start

### Start the system (on the developer PC)

| | Folder | Command | Opens on |
|---|---|---|---|
| 1 | `backend/` | `npm run start:dev` | http://localhost:4000 (API, no page to look at) |
| 2 | `frontend/` | `npm run dev` | **http://localhost:3000** ← use this one |

After pulling new code, stop the backend with Ctrl+C and start it again.

### Test accounts

Every demo account uses the password **`Password123`** on the local system. The trial site uses the password in `TRIAL_SEED_PASSWORD`.

| Role | Email | What this person should be able to do |
|---|---|---|
| School Admin (owner) | `admin@example.com` | Everything |
| Super Admin | `superadmin@example.com` | Everything (system level) |
| Receptionist | `reception@example.com` | Register learners, book lessons, view payments (cannot take money) |
| Instructor | `instructor@example.com` | Own lessons, mark attendance and feedback, view learners |
| Content Manager | `content@example.com` | Online courses and videos, learner progress |
| Accountant | `accounts@example.com` | Fees, payments, refunds, all reports including money |
| Learner | `learner@example.com` | Learner portal only |

**Tip:** use one normal browser window and one private (incognito) window. You can then stay signed in as staff in one and as a learner in the other.

### Things to prepare

- An email address you can open, for the test learner's portal invitation. A second Gmail address, or `yourname+learner1@gmail.com`, works.
- A YouTube video set to **Unlisted**, for the online-course tests. Any short video is fine.

> **Emails on the local system** are not sent. They are printed in the **backend terminal window** (look for `EMAIL (console driver)`), and the invitation and reset links are there. On the trial site they arrive by real email.

---

## 1. Sign-in and accounts

Signed in as: nobody, then **admin**.

- [ ] Open http://localhost:3000. You are sent to the **Sign in** page.
- [ ] Sign in with a wrong password. You see an error and are **not** told whether the email exists.
- [ ] Sign in as `admin@example.com`. You land on the **Overview** dashboard and see "Welcome, Ayesha".
- [ ] Open the account menu (top right) → **My account** → **Change password**. Change it, sign out, and sign in with the new password. Change it back to `Password123` afterwards.
- [ ] Sign out, then click **Forgot password** on the sign-in page and enter `reception@example.com`. A reset link appears in the backend terminal (or arrives by email on the trial). Open it, choose a new password, and sign in with it.
- [ ] Try 11+ wrong passwords within a minute. You are told to wait (rate limit). Wait a minute before continuing.

## 2. School settings

Signed in as: **admin** · Menu: **Administration → School settings**

- [ ] **Details:** change the school name, phone and address, then save. The new name appears in the header.
- [ ] **Lessons & opening hours:** set open days, opening/closing time and lesson length (30 minutes). Setting the closing time before the opening time is refused.
- [ ] **Reminders & alerts:** note the defaults (lesson 24 h, exam 3 days, expiry 30 days, payment reminders Off). Change one, save, reload, and it stays changed.
- [ ] **Email log:** the list opens (it may be empty).

## 3. Staff, roles and permissions

Signed in as: **admin** · Menu: **Administration**

- [ ] **Staff & users → Add staff member.** Enter a name and an email, give them the **Receptionist** role, keep **Set a password now**, press **Generate**, then **Create account**. The "Account ready" box shows the email and password; **Copy details** copies them.
- [ ] Sign in as that person in the private window with those details. Their menu shows only receptionist items: no Payments recording, Reports, Settings or Roles.
- [ ] Try a weak password (e.g. `abc`) when adding someone. It's refused with a clear message.
- [ ] *(Optional)* Add another person with **Email an invitation**. They show as **Invited**; the link is in the backend terminal or email.
- [ ] Back as admin, open that person → change their roles → save. Their menu changes the next time they load a page.
- [ ] Open the person → **Set password** → generate a new one. Their open session is signed out; the old password no longer works and the new one does.
- [ ] **Deactivate** them. In their window, the next click signs them out. **Reactivate** brings them back.
- [ ] **Roles & permissions → New role.** Create a test role with a few permissions and give it to a person. **Delete role** is greyed out while someone has it.
- [ ] Open that person → **Delete** → confirm. They disappear from Staff & users and can't sign in. Adding a new person with the **same email** now works. Past records still show their name.
- [ ] Back in Roles & permissions, **Delete role** now works for the test role. System roles (Receptionist, Instructor…) have no delete button.
- [ ] You can't delete yourself, and an instructor with upcoming lessons can't be deleted until those lessons are moved or cancelled.
- [ ] **Audit log:** you see the actions above (invite, role change, deactivate) with who and when.

## 4. Instructors and vehicles

Signed in as: **admin** · Menu: **School → Instructors / Vehicles**

- [ ] **Instructors:** open the demo instructor (Ishan Driver). Check **Classes they teach** includes **B**, and that **Weekly working hours** are set (e.g. Mon–Sat 08:00–17:00).
- [ ] Add **Leave** for one day next week. That day later shows no free times for this instructor.
- [ ] Set an instructor licence expiry date within the next 30 days and save. This is used for the alert test in section 12.
- [ ] **Vehicles → Add a vehicle:** registration `CAB-1234`, class **B**, Manual. Fill insurance / revenue licence / emission expiry dates and put one of them within 30 days.
- [ ] The vehicle list shows a warning for the expiring document.
- [ ] Open the vehicle → **Maintenance log** → add a service record with cost, odometer and a "Next due" date. Then set **Status → In maintenance**, check it can't be booked, and set it back to **Available**.

### Delete a vehicle or instructor (do this after section 6, once a lesson is booked)

- [ ] Add a spare vehicle (e.g. `CAB-9999`), open it → **Delete** (top right) → confirm. It disappears from the vehicle list. Add `CAB-9999` again: the number is accepted.
- [ ] Open `CAB-1234` (which has a booked lesson) → **Delete**. It is refused with "has 1 upcoming lesson… Move them to another vehicle or cancel them first".
- [ ] Open an instructor with no upcoming lessons → **Delete** → confirm. They leave the instructor list, but their account is still under **Staff & users**, and old lessons still show their name.
- [ ] **Instructors → Add instructor:** the same person is offered again. Adding them brings the profile back.
- [ ] Try **Delete** on Ishan while he has a booked lesson. It is refused.
- [ ] Sign in as **reception**: there is no Delete button on vehicles or instructors.

## 5. Register a learner (workflow 1)

Signed in as: **reception** (or admin) · Menu: **School → Learners**

- [ ] **Register a learner:** fill the form as on the paper form: name with initials, full name, NIC, date of birth, address, district, mobile, **email (yours)**, vehicle classes **B** (and A1 if you like), education, and the office-use fields.
- [ ] Save. A registration number like **2026/0001** is given automatically, and the next learner gets the next number.
- [ ] Register a second learner with the **same NIC or mobile**. You get a possible-duplicate warning.
- [ ] **Search** by name, reg. no. and mobile. **Filter** by status, class and district.
- [ ] Open the learner → **Print** → the registration form prints on one page with Sinhala and English labels.
- [ ] **Edit** a detail and save. **History** on the learner page shows the change.
- [ ] **Change status:** Registered → **In training**.

### Delete a learner

- [ ] Register a spare learner (e.g. "Test Delete"). Signed in as **admin**, open them → **Delete** (top right) → read the message → **Delete**. They disappear from the learner list and search.
- [ ] Register "Test Delete" again with the **same NIC**: it is accepted (the old registration number is not reused).
- [ ] Add a fee to a learner, then try **Delete**: refused with "still owes money". Record the payment, then delete: it works, and the receipt is still under **Payments** with their name.
- [ ] A learner with a booked lesson or a scheduled exam can't be deleted until it is cancelled or removed.
- [ ] A learner who had their WhatsApp link open is signed out, and the link shows "This link no longer works".
- [ ] Signed in as **reception**: there is no Delete button (only admins can delete learners).

### Give the learner portal access (WhatsApp link)

- [ ] On the learner page, **Learner portal → Send portal link on WhatsApp**. WhatsApp opens (WhatsApp Web on a computer) to the learner's mobile number, with a ready message in Sinhala and English and their link. Press Send. Use your own mobile number on the test learner so it arrives on your phone.
- [ ] On the phone, tap the link. The learner portal opens straight away, with no email and no password.
- [ ] Back on the learner page, the card shows "Opened 1 time, last on …".
- [ ] **Copy link** puts the same link on the clipboard, so it can be pasted into any chat or SMS.
- [ ] **Make a new link** → confirm. The old link now shows "This link no longer works", and the phone that was signed in is signed out. The new link works.
- [ ] A learner with only a landline number: the WhatsApp button is disabled with a hint, but **Copy link** still works.
- [ ] Set a learner to **Withdrawn**. Their link stops working.
- [ ] *(Optional)* For a learner with an email address, **Invite by email instead** still sends the old email invitation.
- [ ] The learner portal has: Home, My courses, My schedule, Payments, Exams, My account. No staff pages are reachable. Typing `/dashboard` in the address bar shows "You don't have access".

### Learner portal on a phone

- [ ] Open the portal on a phone (or a narrow browser window). A tab bar sits at the bottom: Home, Courses, Lessons, Payments, Exams. Nothing needs sideways scrolling.
- [ ] The portal opens in **Sinhala** the first time. Tap the language button (top right, 文A icon) → **English**, then **தமிழ்**. Every page changes language, and the choice is remembered after closing and reopening the link.
- [ ] Tap the moon icon: the portal turns dark. Tap the sun: back to light.
- [ ] Avatar → **My account** → **Settings** has the same language and Light / Dark / Same as phone choices as large buttons.
- [ ] Open a course: the video fills the screen width, and the video list below is easy to tap.
- [ ] Notifications (bell) open as a panel across the screen, not cut off at the side.
- [ ] **Home (overview):** a blue banner with the Sonega car, "Hello, <name>". Below: **Your road to a licence** (7 steps from Registered to Licence, with "You are here" on the next step), **How to use this page** (6 cards you can swipe sideways on a phone), **Need help?** with Call and WhatsApp buttons for the school's phone number (set it in Settings → Details). The registration details are not shown to learners.

## 6. Book and run driving lessons (workflow 2)

Signed in as: **reception** · Menu: **School → Lesson calendar**

- [ ] Click a day / **Book a driving lesson**. Choose the new learner, class **B**, instructor Ishan, vehicle `CAB-1234`, and a date. The **free times** appear as buttons.
- [ ] Pick a time, add a pick-up place, and book. The lesson appears on the calendar as **Booked**.
- [ ] Try to book **another learner** with the **same instructor or vehicle at the same time**. That time is not offered, or the booking is refused. Double-booking must be impossible.
- [ ] Pick the instructor's **leave day** or a day the school is closed. There are no free times, or you see "The school is closed on this day".
- [ ] Filter the calendar by instructor and by vehicle, and move between weeks.
- [ ] Open the lesson → **Reschedule** to another time. The learner and instructor each get a notification (🔔 bell).
- [ ] Book a second lesson and **Cancel** it with a reason. It shows crossed out as **Cancelled**.
- [ ] Book a lesson for **today** (a time slot already past works best for the next step).

### Instructor marks the lesson

Signed in as: **instructor** · Menu: **School → My lessons**

- [ ] Today's lesson is listed. Open it → **Attendance: Present**, minutes driven, skill ratings, notes and "What to practise next". Save. The lesson becomes **Completed**.
- [ ] Mark another lesson **Absent**. It shows as **Absent** (no-show).
- [ ] The instructor can only mark their **own** lessons.

### Learner sees it

Signed in as: **the test learner** (private window) · **My schedule**

- [ ] The upcoming lesson shows under **Upcoming lessons**. The completed one shows under **Past lessons** with **Instructor feedback**.
- [ ] The 🔔 bell has notifications for booked / rescheduled / feedback.

## 7. Fees and payments (workflow 3)

Signed in as: **accounts** (accountant) · Open the test learner → **Fees / Payments** section

- [ ] **Add a fee:** "Course fee – Class B", Rs 45,000, optional due date. The balance shows Rs 45,000.
- [ ] **Record a payment:** Rs 20,000, **Cash**. A receipt like **R2026/00001** opens, with the amount **in words**. **Print** it.
- [ ] Record the **same amount again straight away**. You are warned it may be a duplicate and must confirm.
- [ ] Record Rs 10,000 by **Bank transfer / deposit**. The **bank reference / slip number** is required.
- [ ] The balance is now Rs 15,000.
- [ ] **Refund** part of a payment with a reason. The balance goes up by that amount.
- [ ] **Void (entered by mistake)** a payment with a reason. It shows **VOID**, is not counted, and can't be voided twice.
- [ ] **Cancel this fee** on a wrong fee. It drops out of the balance.
- [ ] Menu **Finance → Payments**: **Money received** lists the payments by date with cash/bank totals. **Balances due** lists the learner as owing.
- [ ] As **reception**: payments can be **seen**, but there is **no** "Record a payment" button.
- [ ] As **the learner**, **Payments** shows their fees, payments and receipts. A receipt opens and prints. Internal staff notes are **not** shown.
- [ ] The learner's 🔔 has "Payment received".

## 8. Exams (workflow 4)

Signed in as: **admin** · Test learner page → **Exams** section (or **School → Exams**)

- [ ] Add a **School mock test** for next week with a score out of 40. The learner gets a notification and email.
- [ ] Add a **Written exam (DMT)** with date, time and venue.
- [ ] After the date (or set a past date for testing): **Record result → Passed** for the written exam and **Failed** for a **Trial (DMT)**.
- [ ] Add a second Trial attempt. It shows as **attempt 2**.
- [ ] **Record result → Passed** on the trial for every registered class. You are asked **"Mark the learner as completed?"** Yes sets the status to **Completed**.
- [ ] **Readiness** list on the learner: shows what's done and not yet done.
- [ ] **School → Exams**: filter by dates. Exams in the past without a result show **Result needed**.
- [ ] As **the learner**, **Exams** shows **Coming up**, **Results** and **Your progress**.

## 9. Online courses (workflow 5)

Signed in as: **content** (content manager) · Menu: **Learning → Online courses**

- [ ] **New course:** "Road signs", with a description. **Who can watch:** everyone, or class **B** only.
- [ ] Add a video: paste the **unlisted YouTube link**. The length fills in automatically. Mark it **Required to finish the course**.
- [ ] Add 2–3 more videos and reorder them with **Move up / Move down**. Open **Video preview**.
- [ ] **Publish** the course. Learners it is for get a 🔔 "New course".
- [ ] As **the learner**, **My courses** lists the course. Open it and watch a video **inside the system** (it does not open YouTube).
- [ ] Watch part of a video, leave, and come back. It resumes, and progress is saved.
- [ ] **Skipping ahead does not count.** Drag to the end: the progress bar doesn't jump to 100%.
- [ ] Watch ~90% of each required video. The course shows **Finished**.
- [ ] As **content**, the course's **Learner progress** shows the learner's progress and last watched time.
- [ ] A learner of another class can't see a "class B only" course. **Unpublish** or **Archive** hides it from learners.

## 10. Dashboard

Signed in as: **admin**, then each other role · Menu: **Overview**

- [ ] Admin sees: learners in training, lessons today, received today/this month, owed by learners, today's lessons, exams in the next 2 weeks, vehicles and online learning.
- [ ] **Instructor** does **not** see any money figures.
- [ ] Numbers match what you entered in sections 5–9.

## 11. Reports

Signed in as: **admin** (then **accounts** and **reception**) · Menu: **Insight → Reports**

- [ ] Try the date buttons: **This month, Last 30 days, Last 3 months, This year**.
- [ ] Check each tab: **Lessons, Instructors, Vehicles, Registrations, Exams, Online learning, Money**. The figures match your test data.
- [ ] Click **CSV** on a table and open it in Excel. Sinhala names show correctly.
- [ ] **Money** tab: visible to admin and accountant, **not** to reception.

## 12. Notifications, reminders and emails

- [ ] The 🔔 shows a number for unread items. Click one to open its page, and **Mark all read** clears the number.
- [ ] **Reminders** run every 15 minutes while the backend is running:
  - a lesson booked for tomorrow → the learner gets a reminder about 24 h before
  - an exam in the next 3 days → the learner gets a reminder
  - a vehicle document, maintenance or instructor licence expiring within 30 days → staff get an alert
  - each reminder comes **once only**.
- [ ] **Settings → Email log** lists the emails with status. On the trial site the learner's emails arrive in their inbox. Check spam too.

## 13. Security checks (quick)

- [ ] As **the learner**, change a receipt link's ID in the address bar to another learner's receipt. You get "not found".
- [ ] As **instructor**, open `/dashboard/payments` and `/dashboard/settings`. Both show "You don't have access".
- [ ] Sign in as reception in two browsers. As admin, open **Staff & users → (reception) → Signed-in devices**: both are listed, and **sign out everywhere** ends both.
- [ ] Deactivate a learner's portal account (or set the learner **Withdrawn**). They can no longer use the portal.

## 14. Phone and tablet

- [ ] Open the site on a phone (trial site) or narrow the browser window. The menu collapses, tables scroll sideways, and dialogs fit the screen.
- [ ] As **the learner** on a phone: watch a video, see the schedule, and open a receipt.

### Install the portal as an app (trial site, HTTPS only)

- [ ] **Android (Chrome):** open the learner's WhatsApp link. On **Home**, the blue card "Install the Sonega app" has an **Install** button. Tap it → Install. The Sonega icon appears on the home screen; it opens full-screen at Home, without the browser bar.
- [ ] **iPhone (Safari):** open the link in Safari. The card says to tap **Share ↑ → Add to Home Screen**. Do it, then open the icon. The first time, the app asks for the link: in WhatsApp press and hold the message → **Copy**, then in the app tap **Paste the link**. After that it opens straight to Home.
- [ ] Close the card with **×**: it stays hidden for 14 days. The same card is always on **My account** until the app is installed.
- [ ] Sessions end after a day without use. Open the installed app after that: it signs the learner back in by itself (the link is remembered on the phone).
- [ ] Turn on airplane mode and open a page in the app: a "You're offline" page (Sinhala, Tamil, English) with **Try again**, not the browser's error.
- [ ] **Sign out** from the menu: the app shows "Open your page" and does **not** sign back in until the link is pasted again (for shared phones).
- [ ] As staff, **Make a new link** for the learner: the old link stops working in the installed app too; it asks for the new link.

---

## The five main workflows at a glance

| # | Workflow | Who | Where | Sections |
|---|---|---|---|---|
| 1 | Register learner → send portal link on WhatsApp | Reception | Learners → Register | 5 |
| 2 | Book lesson → instructor marks attendance & feedback → learner sees it | Reception, Instructor, Learner | Lesson calendar, My lessons, My schedule | 6 |
| 3 | Add fee → take payment → receipt → refund/void | Accountant | Learner page, Payments | 7 |
| 4 | Schedule exam → record result → mark completed | Admin | Learner page, Exams | 8 |
| 5 | Create course → add videos → publish → learner watches | Content manager, Learner | Online courses, My courses | 9 |

## Reporting a problem

Send each problem separately, like this:

```
Section / step:  6 – Book a driving lesson, step 3
Signed in as:    reception@example.com
What I did:      Booked Ishan + CAB-1234 at 10:00 for two different learners
What happened:   Both bookings were saved
What I expected: The second one should be refused
Screenshot:      (attach)
Type:            Bug  /  Change request
```

**Bug** = the system does something wrong. **Change request** = it works as built, but the school wants it different. Both are welcome; they're just handled separately.

## Common questions

| Problem | Why / what to do |
|---|---|
| "Failed to load resource: 401" in the browser console on the sign-in page | Wrong email or password. On the local system the demo password is `Password123`. |
| "Too many requests" | Wait one minute (sign-in is limited to 10 tries a minute). |
| No free times when booking | Check: the instructor teaches that class, has working hours that day, isn't on leave; the vehicle is Available and the right class; the school is open that day. |
| WhatsApp button is greyed out | The learner needs a mobile number (07X XXX XXXX). Use **Copy link** for anything else. |
| Learner says the link "no longer works" | Someone made a new link, or the learner is Withdrawn. Send them the current link again. |
| Learner can't see a course | It must be **Published** and meant for that learner's class. |
| No email arrived (local) | Local emails are printed in the backend terminal, not sent. |
| A change in code doesn't show up | Restart the backend (`npm run start:dev`). |
