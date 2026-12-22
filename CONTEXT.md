# Qmenut Product Language

Shared business vocabulary for describing Qmenut consistently to restaurant owners,
guests, salespeople, and product contributors.

## Market

**Launch client**:
A concept-led independent restaurant, café, or small hospitality group with a defined
brand and ambitions to develop its proposition, but without an owned website where guests
can browse its current menu.
_Avoid_: Any restaurant, venue defined only by category, price-only buyer

**Evaluating guest**:
A guest comparing a restaurant with other options before deciding whether to visit, often
after discovering it through a map, search result, social profile, or recommendation.
_Avoid_: Lead, traffic, scan

**Restaurant**:
The hospitality business that subscribes to Qmenut and controls the experience presented
to its guests.
_Avoid_: Tenant, account, user

**Guest**:
A person exploring or visiting a restaurant through its Qmenut experience.
_Avoid_: End user, traffic, scan

**Branch**:
One physical venue with its own published experience and subscription.
_Avoid_: Tenant, instance

**Group**:
One restaurant brand operating two or more branches under a shared commercial
relationship, centralized billing, and one price per branch in Qmenut.
_Avoid_: Franchise when the business is not franchised, multi-tenant account

## Access

**User account**:
A global identity identified by email that can sign in to Qmenut and may belong to one or more
restaurants.
_Avoid_: Guest, restaurant, membership

**Restaurant membership**:
The relationship between a user account and one restaurant, including its role and active
state. A membership is the authorization boundary for the admin panel.
_Avoid_: User, account, branch access

## Product

**Qmenut**:
The product and commercial brand, always written with a final “t”.
_Avoid_: Qmenu, QMenu, Q-menu

**Direct digital channel**:
The restaurant-owned web presence that connects the restaurant directly with guests
before, during, and after a visit, without requiring a marketplace or downloaded app.
_Avoid_: Digital menu, QR menu, menu software

**Professional digital presence**:
A branded, coherent, and readable presentation that gives evaluating guests confidence
that the restaurant takes the same care online as it does in the venue.
_Avoid_: Premium UX, better technology, modern website

**Always-on presence**:
A guest-facing presence that delivers value continuously while requiring restaurant staff
to intervene only when information changes or they want to review results.
_Avoid_: Daily-use tool, engagement platform, another task for the owner

**Functional refinement**:
Qmenut's standard of clear hierarchy, brand coherence, legibility, and frictionless use,
with motion used only when it helps rather than to attract attention to itself.
_Avoid_: Fancy design, animation-heavy experience, technical quality

**Public menu**:
The guest-facing part of the direct digital channel where the restaurant presents its
food, drinks, prices, choices, and allergen information.
_Avoid_: PDF menu, QR menu

**Onboarding**:
The assisted setup in which Qmenut turns the restaurant's existing menu and brand
material into a ready-to-use channel before the restaurant takes control of routine edits.
_Avoid_: Data entry, account creation

**Self-managed menu**:
A menu whose routine content, prices, availability, and corrections are maintained by the
restaurant after onboarding; Qmenut provides product support but no manual editing service.
_Avoid_: Managed menu, menu concierge

**Demo restaurant**:
A realistic example restaurant used to demonstrate the complete Qmenut experience; it is
product proof, not customer or commercial proof.
_Avoid_: Customer example, case study

**Launch beta**:
The first cohort of ten restaurants in Spain and ten in Venezuela that use Qmenut for
three months in exchange for close feedback, basic onboarding participation, and the
possibility of a testimonial before moving to a paid launch offer.
_Avoid_: Free plan, permanent trial

**Product evolution**:
Improvements Qmenut releases to the shared platform for its restaurant base rather than
custom development controlled by one restaurant.
_Avoid_: Bespoke development, included custom feature

**Core plan**:
The subscription for Qmenut's direct digital channel and its non-transactional product
improvements; future ordering, delivery, rider, and payment capabilities are excluded.
_Avoid_: All future Qmenut products, delivery-inclusive plan

**Feature request**:
Feedback considered alongside requests from other restaurants and Qmenut's product
direction; submitting one does not commit Qmenut to building it.
_Avoid_: Requirement, committed feature

**Business signal**:
An observed interaction that helps a restaurant estimate attention or activity without
proving that a visit, contact action, or menu view produced a sale.
_Avoid_: Sale, conversion, customer count

**Source price currency**:
The currency in which the restaurant enters and maintains its menu prices. For the
Venezuelan beta, the proposed source price currency is USD.
_Avoid_: Base currency when speaking to restaurant owners, settlement currency

**Derived display price**:
A guest-facing amount calculated from the source price using a named exchange rate,
without replacing the restaurant's source price. For Venezuela, the proposed derived
display price is VES using the official BCV rate.
_Avoid_: Price entered by the restaurant, guaranteed real-time price

**Restaurant-selected display rate**:
The VES-per-USD rate that a Venezuelan restaurant stores and controls in Qmenut for its
guest-facing derived prices. The owner and authorised restaurant operators may change it;
it is independent from the external market reference.
_Avoid_: Official BCV rate, automatic rate, source price currency

**Market exchange-rate reference**:
A read-only external reference captured from BCV sources by Ming Exchange Rate Worker and
exposed to Qmenut through a private service binding. It informs the admin panel but never
changes menu prices or the restaurant-selected display rate.
_Avoid_: Restaurant-selected display rate, price source, public exchange-rate API

**Consent-light analytics**:
Measurement configured without tracking cookies or persistent analytics identifiers on
the guest's device, while retaining only storage that is technically necessary for a
feature the guest requests. Whether a consent banner is unnecessary depends on the final
configuration and legal review.
_Avoid_: Cookie-free website, no consent required under all circumstances

**Domain custody**:
Qmenut's operational control of a restaurant's domain and Cloudflare configuration while
recognizing the restaurant's ownership rights, right to request a transfer, and right to
use it until the paid registration period ends after cancellation.
_Avoid_: Qmenut-owned domain, non-transferable domain

**Brand domain**:
The principal domain registered and managed for one restaurant brand under Qmenut's
domain-custody policy.
_Avoid_: Qmenut domain, platform domain

**Branch subdomain**:
A location-specific hostname beneath the brand domain that publishes one branch's Qmenut
experience.
_Avoid_: Separate website, branch path

**Product support**:
Help using Qmenut or resolving product problems through WhatsApp during business hours;
it excludes manual menu editing and round-the-clock availability.
_Avoid_: Managed service, 24/7 support, menu editing service

**Roadmap feature**:
A capability Qmenut intends to build but does not currently sell or promise as available.
Delivery is presently a roadmap feature.
_Avoid_: Coming feature, included soon

**Image publication intent**:
The restaurant's requested image selection for a logo, gallery, category, or dish,
which becomes visible once its images are ready. A newer selection replaces the earlier intent.
_Avoid_: Image processing job, upload status

**Image upload ownership**:
The relationship between an uploaded image and the restaurant, branch, and purpose
that may use it in Qmenut.
_Avoid_: Processing lifecycle, image publication

## Loyalty

**Loyalty card**:
A guest's stamp balance at one restaurant, identified by their email and shared by all of
its branches.
_Avoid_: Account, wallet, membership

**Stamp**:
The loyalty unit a guest collects, usually one per product bought, and spends on rewards.
_Avoid_: Point, visit

**Venue code**:
The four-digit code, different for each branch and changing every few minutes, that staff
read out to prove a guest is at the branch.
_Avoid_: Branch code, PIN, token

**Stamp request**:
A guest's claim, made with a branch's venue code, for a number of stamps for what they
bought on one visit. It stays pending until staff accept it, accept fewer, or decline it,
or until it has gone unanswered for 12 hours and is accepted automatically.
_Avoid_: Earn request, stamp claim, pending earn

**Pending stamps**:
Stamps in a stamp request that staff have not yet accepted. They show on the guest's card
but cannot be spent.
_Avoid_: Provisional balance, unconfirmed stamps

**Stamp request limit**:
The most stamps one stamp request may claim, set by the restaurant.
_Avoid_: Max per visit, quantity cap

**Reward**:
Something a guest can get for a set number of stamps, such as a free dish or a discount.
_Avoid_: Prize, perk

**Redemption**:
A guest spending stamps on a reward. It stays pending until staff validate it at the
counter, and the stamps are deducted only then.
_Avoid_: Claim, stamp request

## Club

**Club**:
A restaurant's paid membership offer: guests pay a monthly fee to the restaurant and get an
allowance of one item. Qmenut staff switch it on per restaurant by agreement.
_Avoid_: Subscription (that is the restaurant's Qmenut plan), loyalty program

**Club plan**:
One offer in a restaurant's club: an item, a quantity, a window (per day or per billing
month) and a monthly price.
_Avoid_: Tier, package, reward

**Membership**:
A guest's paid enrolment in one club plan, identified by their email. A guest holds at most
one active membership per restaurant; it is valid at every branch.
_Avoid_: Subscription, loyalty card, account

**Club pass**:
The page that proves a membership, opened from a link emailed to the member and remembered on
one device at a time.
_Avoid_: Card, ticket, QR

**Allowance**:
How many of a club plan's item a member may still take in the current window.
_Avoid_: Credits, balance, stamps

**Club redemption**:
A member taking one item of their allowance, confirmed with the branch's venue code and
counted at once, without staff validation.
_Avoid_: Redemption (that spends stamps), claim

## Reservations

**Reservation**:
A guest's hold on one table at one branch for one reservation slot. It is booked as soon
as the guest sends it and stays pending (not confirmed) until the guest confirms it; pending
and confirmed reservations both hold the table until the guest or staff cancel it.
_Avoid_: Booking, table request

**Reservation slot**:
A start time, chosen by the restaurant, at which a branch takes reservations.
_Avoid_: Hour, time button, shift

**Slot capacity**:
The maximum number of online reservations a branch takes for one reservation slot,
whatever the party size. The restaurant sets it below its tables to leave room for walk-ins
and phone bookings. Pending and confirmed reservations both count; a slot that has reached
it is full.
_Avoid_: Covers, seats

**Online party limit**:
The largest party a guest can reserve online at a branch; larger groups contact the
branch directly.
_Avoid_: Max covers, group size

**Reservation window**:
The period in which a reservation slot can be booked: from a set number of days ahead
until a set lead time before the slot starts.
_Avoid_: Booking horizon, availability

**Slot closure**:
A date, or one reservation slot on a date, that staff have closed to online reservations,
for example for a holiday, a private event, or tables taken by phone.
_Avoid_: Block, blackout, manual booking

**Manage link**:
The link in a guest's reservation emails that opens their reservations on `/reservar`,
where one tap confirms or cancels. Opening it changes nothing by itself.
_Avoid_: Confirmation link, magic link

**Reminder**:
The email sent a set time before the slot of a pending reservation, with the manage link.
Reservations booked after that time get none.
_Avoid_: Attendance check, confirmation request

**Unconfirmed reservation**:
A pending reservation: the guest has not confirmed it. It still holds its table and the
guest is expected; staff decide whether to call or give the table away.
_Avoid_: No-show, released reservation

## Notifications

**Notification**:
A notice shown to one restaurant member in the admin panel about something that needs their
attention, and possibly also delivered to their push devices. Qmenut support accounts never
receive restaurant notifications.
_Avoid_: Alert, message

**Announcement**:
A notification written by Qmenut for restaurants, such as product news, maintenance or an
upgrade offer, rather than one caused by activity at the restaurant.
_Avoid_: Broadcast, newsletter, message

**Push device**:
A phone, tablet or computer on which a member has turned on push notifications; it follows
one or more of the restaurant's branches and receives pushes only for those.
_Avoid_: Subscription, endpoint, browser

## Ordering

**Order**:
A guest's order for dishes from one branch's public menu, sent from the menu itself. It
reaches the restaurant as soon as the guest sends it. Its fulfillment is pickup or delivery.
_Avoid_: Cart, purchase

**Fulfillment**:
How an order reaches the guest: pickup, collected by the guest at the branch, or delivery,
taken to the guest's address by one of the restaurant's riders.
_Avoid_: Order type, shipping

**Pickup order**:
An order the guest collects at the branch.
_Avoid_: Takeaway

**Delivery order**:
An order one of the restaurant's riders takes to the guest's address, inside the branch's
delivery distance, for the branch's flat delivery fee.
_Avoid_: Shipment, dispatch

**Rider**:
A restaurant member who delivers its delivery orders with the rider app. Riders see only their
branches and have no access to the admin.
_Avoid_: Driver, courier, motorizado (in code and docs)

**Delivery queue**:
The accepted delivery orders of a branch that no rider has taken yet. Any rider of the branch
can take one; the first to take it keeps it unless staff release it.
_Avoid_: Dispatch, assignment

**Payment option**:
A way a branch lets guests pay for an order: online, through the restaurant's own payment
account; in person, at pickup or at the door on delivery; or reported, paid beforehand
straight to the restaurant. The restaurant chooses which options each branch offers; Qmenut
never holds the money.
_Avoid_: Checkout type

**Payment method**:
A specific way a branch takes money, such as Pago Móvil, Zelle, USD cash or card at the
counter, with the details a guest needs to pay it and an optional surcharge such as IGTF.
In-person and reported payments name one.
_Avoid_: Payment option (that is online, in person or reported)

**Reported payment**:
A payment the guest makes before the order is prepared, straight to the restaurant's account
by a payment method with no integration, then reports with its reference. Staff accept the
order only once they find the payment.
_Avoid_: Manual payment, transfer order

**Unpaid order**:
An order the guest will pay in person, at pickup or at the door. Staff or the rider mark it
paid when the guest receives it.
_Avoid_: Pending payment, cash order

**Pickup time**:
When the guest will collect a pickup order: as soon as possible, or a time later the same
day within the branch's opening hours. As soon as possible means now plus the prep time.
_Avoid_: Slot, delivery time

**Prep time**:
The minutes a branch needs to have a typical order ready, set by the restaurant.
It sets the earliest pickup time.
_Avoid_: Wait time, ETA

**Paused ordering**:
A branch temporarily taking no new orders, switched by staff, for example during a
rush, or switched automatically after two orders in a row expire. Orders already sent are
unaffected; only staff turn ordering back on.
_Avoid_: Closed, offline

**Order link**:
The link in a order's emails that opens the order's live status. Knowing it is
enough to view the order; the guest needs no account or code.
_Avoid_: Tracking link, magic link

**Order contact**:
The name, phone and email a guest gives with a order. Staff use the phone to reach
the guest; emails go to the address. Giving them does not join the restaurant's loyalty
program.
_Avoid_: Customer account, guest profile

**Order acceptance**:
Staff accepting or rejecting a order. On acceptance they may move the pickup time
later. Online payment is only charged once the order is accepted.
_Avoid_: Confirmation, approval

**Expired order**:
A order no one accepted or rejected within 10 minutes. It ends without being
prepared or charged, and the guest is told by email.
_Avoid_: Missed order, auto-cancelled order

**Orderable dish**:
A dish a guest can add to an order: its category is open for ordering and the dish is
available at the chosen time. The restaurant closes whole categories to ordering,
such as wines or the set menu; their dishes still show on the menu.
_Avoid_: Takeaway item, pickup product

**Order line**:
One dish in a order, with its chosen options, extras, quantity and price, copied
when the guest sends the order so later menu edits never change it.
_Avoid_: Cart item, order item

**Ordering access**:
Whether a branch can take orders. Qmenut staff switch it on per branch after
agreeing terms with the restaurant; it does not depend on the branch's plan.
_Avoid_: Pickup plan, ordering add-on

**Cancelled order**:
A order called off before it was collected: by the guest until staff accept it, or
by staff at any time. A cancelled order paid online is refunded in full; partial refunds
are made in the restaurant's own payment account.
_Avoid_: Rejected order, refunded order

**Not-collected order**:
An accepted pickup order the guest never collected, marked so by staff, or a delivery order
the rider could not hand over (not delivered). It records the
outcome only.
_Avoid_: No-show, abandoned order
