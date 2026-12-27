# Changelog

## Unreleased

### Changed

- Preview overdue invoice counts and balances by currency in three widget sizes without contacting Stripe.
- Upgrade both host and client to Aides 0.8.6 or later. This change adds no permissions.

## 1.0.0

### Added

- Review Stripe sandbox payments, charge attempts, refunds, open invoices and subscriptions in English or Simplified Chinese.
- Find partially paid overdue invoices and check each paid allocation. Review overdue balances by currency in the widget.

### Security

- Enable Stripe in an Area on compatible hosts and clients. Bind one sandbox account and authorize only the necessary reads with a dedicated restricted key.
- Keep results in the native interface. The Skill provides guidance only. Disconnect locally and expire the key separately in Stripe to retire access.
