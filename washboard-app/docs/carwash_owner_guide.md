# 🚗 Washboard - Complete Guide for Car Wash Owners

**Welcome to Washboard!** This guide will help you understand and use your new digital queue management system.

**Watch first (about a minute):** [a whole day at the counter](videos/washboard-demo.mp4),
with the counter PC and a customer's phone side by side. For customers there's a
half-minute [how to book](videos/washboard-how-to-book.mp4) you can send or show.

[![The demo video: the counter dashboard next to a customer's phone](videos/washboard-demo-poster.jpg)](videos/washboard-demo.mp4)

---

## 📖 Table of Contents

1. [What is Washboard?](#what-is-washboard)
2. [How It Replaces Pen and Paper](#how-it-replaces-pen-and-paper)
3. [Getting Started](#getting-started)
4. [Daily Operations](#daily-operations)
5. [Staff Accounts](#staff-accounts)
6. [Common Scenarios](#common-scenarios)
7. [Troubleshooting](#troubleshooting)
8. [Tips for Success](#tips-for-success)

---

## What is Washboard?

Washboard is a **browser-based queue management system** that replaces your paper logbook with a digital solution accessible from any device with internet access.

### What Problems Does It Solve?

**Before Washboard (Pen and Paper):**
- ❌ Lost or damaged logbooks
- ❌ Unclear handwriting
- ❌ No way to contact customers when ready
- ❌ Manual queue reordering when customers are late
- ❌ Customers must physically wait at your shop
- ❌ No record of daily bookings

**With Washboard:**
- ✅ All bookings stored safely online
- ✅ Clear, typed information
- ✅ A **Message** button on each customer who left a Messenger link
- ✅ Reorder the queue (More → Move up / Move down)
- ✅ Customers can book remotely and come when ready
- ✅ Past bookings kept in the Done and Cancelled tabs

---

## How It Replaces Pen and Paper

### Traditional Process

```
1. Customer walks in
2. You write: Name, Plate #, Car Model in logbook
3. Tell customer: "You're #5 in line, come back in 2 hours"
4. Customer leaves, might not return
5. You manually cross out names when done
```

### Washboard Process

```
1. Customer walks in (or sends Facebook message)
2. You create a "Magic Link" (takes 10 seconds)
3. Customer scans QR code or clicks link
4. They fill in their car details on their phone
5. System automatically adds them to queue
6. You manage queue from your dashboard
```

**Key Difference:** Customer does the data entry on their phone, reducing your workload!

---

## Getting Started

### Your First Login

1. **Open Your Browser**
   - Chrome, Firefox, Safari, or Edge
   - On phone, tablet, or computer
   
2. **Go to Your Link**
   - Your developer will provide: `https://washboard.ithinkandicode.space`
   - Bookmark this page!

3. **Login Credentials**
   - Branch Code: `MAIN` (or your custom code)
   - Username: `[your-username]`
   - Password: `[your-password]`
   
   ⚠️ **Keep these safe!** Anyone with these can access your queue.

![The login page: branch code, username, password](images/guide/01-login.png)


### Your account and your staff's accounts

There is no public sign-up page. Nobody can make an account without you.

Your own account is an **admin** account. If you had an account before
September 2026, your developer switches it to admin for you; if you had none,
your developer sends you an admin invite link, which works like the staff
invites below.


Everyone else joins from an **invite link** that you create on the Staff page
(see [Staff Accounts](#staff-accounts)). They pick their own username and
password, so you never have to know or pass on anyone's password. Give each
person their own invite rather than sharing one login: you can then remove one
person's access without changing everyone's password.

### What You'll See

![The counter dashboard: shop status and the New customer link button at the top, the waiting cars below, each with Start washing and More](images/guide/08-dashboard-queue.png)


After logging in, you'll see the **Dashboard** with:

- **Shop status** (top left): open or closed, how many cars are waiting, and
  the wait a new car would have. **Close shop…** or **Reopen shop** is here
- **New customer link** (top right): the big blue button
- **Tabs**: Waiting, In service, Done, Cancelled, each with its count
- **The queue**: one card per car, front of the queue first
- **Navigation**: Queue, Booking links, Staff (admins only), Account and Log out

If the internet drops, an orange bar says **Can't reach the queue**. You stay
logged in, the last queue stays on screen, and it retries every 10 seconds.

---

## Daily Operations

### Put Washboard on the counter PC or tablet as an app

Washboard can sit on the desktop or home screen like an app, with its own
icon and no browser address bar. Log in first, then:

- **Chrome or Edge (PC, Android):** click the install icon at the right of the
  address bar (or menu → **Install Washboard counter**). On Android: menu → **Add to
  Home screen**
- **iPhone or iPad (Safari):** Share → **Add to Home Screen**

It opens straight on the queue. Customers don't need this; their links work in
any browser.

### Opening for the Day

1. **Login** to your dashboard
2. Check **Shop Status** at the top
3. If closed, click **Reopen shop**
4. Status will show: **Open · taking bookings**

### Creating booking links (for walk-in customers)

**When a customer walks in:**

1. Click **New customer link** on the dashboard (or **Booking links** in the
   top navigation)
2. *Optional:* Enter customer name and Messenger handle
3. Click **Make link and QR code**
4. Turn the screen to the customer so they can scan the QR code with their
   phone camera
5. *Or* click **Copy link** and send it to them on Messenger
6. Click **Done** when they've scanned it

![A new booking link with its QR code and Copy link button](images/guide/05-magic-link.png)


**What happens next:**
- Customer opens link on their phone and sees whether you're open and how
  many cars are ahead of them
- They fill in:
  - Plate number (required)
  - Make and model (required)
  - Messenger link (optional, so you can message them when they're nearly up)
  - Under **More details**: name, arrival time, notes (all optional)
- They tap **Join the queue**
- **Booking appears in your queue automatically!**

If the shop is closed when they open the link, they see **Closed right now**
with your reason, and that their link still works. The page checks every
minute and turns into the booking form by itself when you reopen. If you close
while they're filling in the form, it switches within a minute and keeps what
they typed.

<p>
  <img src="images/guide/06-booking-form.png" width="240" alt="The booking form on a customer's phone">
  <img src="images/guide/07-queue-status.png" width="240" alt="The customer's live queue page: their place, their car, and when it last updated">
</p>


### Managing the Queue

Your dashboard shows all bookings in tabs:

#### **Waiting tab** (the active queue)
- Each card shows the position, plate, car, name and estimated wait
- The car at the front has a blue outline

**Actions on each card:**
- **Start washing** - moves the car to "In service"
- **More** → **Move up** / **Move down** - change the order
- **More** → **Cancel booking…** - pick a reason on the card, then
  **Cancel booking** (or **Keep it**):
  - Customer no-show
  - Customer cancelled
  - Duplicate booking
  - Shop closed unexpectedly
  - Other

Customers' pages follow your changes within about 10 seconds.

#### Messaging customers when their turn is near

Washboard doesn't send any messages by itself. The booking form tells
customers who leave a Messenger handle that you'll message them when their
turn is coming, so someone has to do it by hand:

1. Watch for a car that's about two places from the front
2. Click **Message** on their card (it only appears if they left a
   Messenger link). Messenger opens in a new tab
3. Send something like "Your car is nearly up, please head over now"

If they typed a name instead of a link (for example "Juan Dela Cruz"), the
card shows what they typed, as plain text rather than a button. Search for it
in Messenger instead.

#### **In service tab**
- Cars currently being washed
- **Action:** Click **Finish** when done. The customer's page says it's done

![The In service tab with one car being washed and a Finish button](images/guide/11-in-service.png)


#### **Done tab**
- Completed bookings (history)
- No actions needed

#### **Cancelled tab**
- Shows cancelled bookings with reasons
- Helps track why customers don't show up

### Closing for the Day

1. Click **Close shop…**
2. Pick a reason:
   - Full queue / No available slots
   - Under maintenance
   - Power outage
   - Water supply issue
   - Staff shortage
   - Weather interruption
   - Closed early
   - Holiday / Special event
3. Click **Close shop** (or **Keep open** to change your mind)

![The Close the shop dialog with a list of reasons](images/guide/10-close-shop.png)


**Result:** New bookings are blocked. Existing queue remains visible.
Customers who open a link see your reason, and their link still works when
you reopen. Customers already waiting see it on their queue page within about
10 seconds, and keep their place. The exception is **Full queue / No available
slots**: that only stops new bookings, so waiting customers see no change.

---

## Staff Accounts

Admins see **Staff** in the dashboard's top navigation.
Receptionists don't; they can only change their own password.

### Inviting a new staff member

1. Click **Staff**
2. Under **Invite someone**, type who it's for, e.g. "Rico, weekend shift"
   (optional, but it helps you tell invites apart)
3. Pick a role: **Receptionist**, or **Admin (can manage staff)** for someone
   who should also manage accounts
4. Click **Create invite link**
5. Send the link by Messenger or SMS, or let them scan the QR code

![The Staff page after creating an invite: the link, its QR code and the list of accounts](images/guide/03-staff-invite.png)


The link works once and expires after 7 days. It's shown only once, so send
it straight away; if you lose it, revoke it and create a new one. When they
open it they choose a username and a password of at least 12 characters, and
they're logged in.

<img src="images/guide/04-invite-signup.png" width="260" alt="The invite page on a phone: choose a username and password">


Unused invites are listed under **Waiting to be used**. Click **Revoke** on
any you no longer need, for example if you sent one to the wrong person.

### When someone forgets their password

1. Click **Staff**
2. Find them under **Accounts** and click **Reset password**
3. Send them the link that appears

![A one-time reset link shown on the Staff page](images/guide/12-staff-reset.png)


The link works once, for 24 hours. They choose a new password, and any other
phone or computer they were logged in on is logged out. You never see their
password.

### When someone leaves

Click **Remove access** next to their name. They're logged out immediately
and can't log in again. Their name stays on the bookings they handled.
**Restore access** undoes it.

### Changing roles

**Make admin** and **Make receptionist** switch someone's role. A few rules
keep you from locking yourself out:

- You can't change your own role or remove your own access; another admin
  has to do it.
- The last active admin can't be removed or made a receptionist.

### Changing your own password

![The Account page with the Change password form](images/guide/13-account.png)


Click **Account** in the top navigation, then fill in **Change password**.
This works for everyone, not only admins. Your other devices are logged out.

---

## Common Scenarios

### Scenario 1: Customer Arrives Early

**Problem:** Customer #5 arrives before customer #3

**Solution:**
1. Find customer #5 in queue
2. Click **More** → **Move up** until they're at the front
3. Click **Start washing**

### Scenario 2: Customer Doesn't Show Up

**Problem:** Customer #2 hasn't arrived after 30 minutes

**Solution:**
1. Find their booking
2. Click **More** → **Cancel booking…**
3. Pick **Customer no-show**
4. Click **Cancel booking**
5. Queue automatically reorders

![Cancelling a booking on its card: pick a reason, then Cancel booking](images/guide/09-cancel-reason.png)


### Scenario 3: Rush Hour - Full Queue

**Problem:** Too many customers, need to close temporarily

**Solution:**
1. Click **Close shop…**
2. Pick "Full queue / No available slots"
3. Existing customers can still track their position
4. New bookings are blocked
5. When ready: Click **Reopen shop**

### Scenario 4: Multiple Cars for One Customer

**Problem:** Customer wants to wash 2 cars

**Solution:**
1. Create 2 separate booking links
2. Customer fills out form twice (different plates)
3. Both appear as separate bookings in queue

### Scenario 5: Emergency Closure (Power/Water)

**Problem:** Sudden power outage, need to close immediately

**Solution:**
1. Click **Close shop…**
2. Pick "Power outage" or "Water supply issue"
3. Customers with their queue page open see the reason within about 10
   seconds. **Contact the others**: click **Message** on each card
   (only customers who left a Messenger link have one)
4. If you can't wash the cars already in the queue, cancel each booking
   with reason "Shop closed unexpectedly"
5. When resolved: Click **Reopen shop**

---

## Troubleshooting

### "I can't login"

**Check:**
- ✓ Correct branch code? (Usually `MAIN`)
- ✓ Username is lowercase?
- ✓ Password is correct? (case-sensitive)
- ✓ Internet connection working?

**Forgot the password?** A staff member asks you (or another admin) for a
reset link from the Staff page. If you're the only admin and you've forgotten
yours, contact your developer.

**If still stuck:** Contact your developer.

### "The invite link doesn't work"

It says "expired or was already used" when it's more than 7 days old, has
been used, or was revoked. Create a new one on the Staff page. If the person
already made an account with it, they should log in instead.

### "I don't see the Staff button"

Only admins see it. Ask another admin to click **Make admin** next to your
name, or ask your developer if there's no other admin.

### "Booking disappeared from queue"

**Possible reasons:**
- You or someone else marked it "Done" or "Cancelled"
- Check **"Done"** or **"Cancelled"** tabs

**Prevention:** Be careful with button clicks!

### "Customer can't access magic link"

<img src="images/guide/15-link-used.png" width="260" alt="What a customer sees when they open a link that was already used">


**Check:**
- ✓ Link was copied completely? (very long URL)
- ✓ Link hasn't expired? (valid for 24 hours)
- ✓ Link wasn't already used?
- ✓ Customer has internet connection?

**Solution:** Generate a new magic link.

### "Dashboard isn't updating"

**The system auto-refreshes every 10 seconds.** "Updated … ago" above the
queue shows when it last did. An orange **Can't reach the queue** bar means
the internet or the server is down; it keeps retrying, or click **Retry now**.

**Manual refresh:**
- Press `F5` on keyboard
- Or click browser refresh button

### "I clicked wrong button (accidental Finish/Cancel)"

**Currently:** Cannot undo. Be careful!

**Best practice:** 
- Double-check before clicking
- Keep queue tab visible to avoid mistakes

---

## Tips for Success

### For Your Staff

**Train your receptionists on:**
1. How to create magic links (practice 10 times)
2. When to use Move Up/Down (customer prioritization)
3. How to handle cancellations (always select correct reason)
4. How to close/reopen shop properly

**Give each receptionist their own account** with an invite link from the
Staff page, and remove their access on their last day.

**Create a cheat sheet** with:
- The login address and branch code (not passwords)
- "Generate Magic Link" steps (with screenshots)
- Common scenarios and solutions

### For Your Customers

Every page has a **Feedback** button (bottom right). Customers and staff can
use it to report a problem or suggest something; the developer reads it.

<img src="images/guide/14-feedback.png" width="260" alt="The Feedback dialog on a customer's phone">


**Promote the new system:**
- "We now accept online bookings!"
- "Scan QR code to join queue from anywhere"
- "Leave your Messenger and we'll message you when you're nearly up"

**Post signs:**
- At entrance: "Scan to join queue"
- At cashier: QR code display
- On Facebook: "Click here to book: [your link]"

### Best Practices

**Daily:**
- ✅ Check shop status is "Open" in morning
- ✅ Monitor queue length during rush hours

**Weekly:**
- ✅ Review "Cancelled" reasons (spot patterns)
- ✅ Ask staff whether customers with a **Message** button are getting a message
  before their turn

**Monthly:**
- ✅ Check the Staff page: remove access for anyone who has left, and
  anyone whose "Last login" you don't recognise
- ✅ Review system performance with developer
- ✅ Suggest improvements based on usage

### Security Reminders

Washboard's privacy notice is at `/privacy` (linked from the login page and
the booking form). It says what's stored about customers and staff, and for
how long, so you can answer customers who ask.

<img src="images/guide/16-privacy.png" width="260" alt="The privacy notice on a phone">

**DO:**
- ✅ Logout when leaving your device unattended
- ✅ Keep login credentials private
- ✅ Use strong passwords (12+ characters)
- ✅ Logout from public devices (internet cafes)

**DON'T:**
- ❌ Share one login between staff (invite each person instead)
- ❌ Post invite or reset links in group chats; send them to the one person
- ❌ Share your password with customers
- ❌ Leave dashboard open on customer-facing screens
- ❌ Use same password for other websites
- ❌ Write password on paper near your computer

---

## Need More Help?

### Quick Reference Card

Print and laminate this:

```
WASHBOARD QUICK REFERENCE

LOGIN: https://washboard.ithinkandicode.space
Branch: MAIN | User: [your-user]
(Don't write the password on this card.)

CUSTOMER ARRIVES:
1. New customer link → Generate
2. Show QR code or send link
3. Customer fills form on phone

MANAGE QUEUE:
- Start washing = Begin washing
- Finish = Done
- More → Cancel booking = Remove booking, then pick a reason
  (Customer no-show, Customer cancelled,
  Duplicate booking, Shop closed unexpectedly,
  Other)
- More → Move up/down = Change order

CLOSE SHOP: Click "Close shop…" → Pick reason

OPEN SHOP: Click "Reopen Shop"

STAFF (admins): Staff → Create invite link
FORGOT PASSWORD: ask an admin for a reset link

HELP: Contact [developer name/number]
```

### Contact Your Developer

**For technical issues:**
- Email: [developer email]
- Phone: [developer number]

**For training requests:**
- Schedule a 1-hour refresher session
- Request custom features

---

## Summary

Washboard replaces your **paper logbook** with a **digital queue system** that:
- Saves you time (customers enter their own data)
- Reduces errors (no illegible handwriting)
- Improves customer experience (remote booking, a Messenger link to reach each customer)
- Keeps a record of every booking and cancellation

**Most important:** The system is designed to be **simple and intuitive**. If something feels complicated, it probably is - ask your developer to simplify it!

---

**Document Version:** 1.1 (September 2026: staff accounts, invite-only signup)  
**For technical documentation, see:** `washboard-app/README.md`  
**System Status:** ✅ Production Ready  
**Live System:** https://washboard.ithinkandicode.space
