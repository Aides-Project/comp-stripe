# Stripe sandbox access

[简体中文](access.zh-Hans.md) · [Back to the guide](../README.md)

## Before connecting

Use a [dedicated sandbox](https://docs.stripe.com/sandboxes) with synthetic records under the merchant’s direction. Verify the selected workspace, host and permitted users. The merchant administrator must confirm both the sandbox and the exact permissions in the Dashboard. Give the Aides connection a distinct name so users can tell accounts apart.

Use a [dedicated restricted key](https://docs.stripe.com/keys) from the same sandbox as the connected `acct_` account. Select **Read** only for the resources needed below. Leave everything else off, including all writes and access on behalf of connected accounts. Only the host’s secure account form should receive this credential. Never send it to Chat, a model or the package author. Do not connect if you cannot verify the scope or environment.

The host accepts the restricted test prefix only. A prefix cannot certify read-only permissions or distinguish the merchant's dedicated sandbox from legacy test mode. Before each query, the adapter fetches the owning account via `GET /v1/account` and compares its ID with the connection and the single approved resource. It rejects live business objects and mismatched IDs. If this identity read fails, stop. Do not substitute a full key, delegate through Connect or test access with a write.

## Select only necessary reads

The local Aides permissions and the [Stripe key permissions](https://docs.stripe.com/keys/permissions-reference) are checked separately. The adapter uses fixed GET routes on api.stripe.com.

| Task | Aides permission | Stripe read permission | Request after account verification |
| --- | --- | --- | --- |
| PaymentIntents | `payments.read` | `payment_intent_read` | /v1/payment_intents |
| Attempts and refunded amounts | `charges.read` | `charge_read` | /v1/charges for the selected PaymentIntent |
| Open invoices or overdue totals | `invoices.read` | `invoice_read` | /v1/invoices |
| Paid allocations | `invoices.read` and `allocations.read` | `invoice_read` | /v1/invoices/{id} then /v1/invoice_payments for the same invoice |
| Subscriptions | `subscriptions.read` | `subscription_read` | /v1/subscriptions |

Select individual operations in the Area. An invoice permission can support the widget’s currency summary without sharing individual invoices with it. The host sends the chosen dates, provider-side filters, object references and pagination parameters as applicable. It applies additional filters and calculations locally. The widget receives currency, overdue count, remaining balance and partially paid overdue count per group, plus report status, time window and retrieval metadata. A widget cannot request individual invoice rows.

## Resolve incomplete checks

- Detail pages show up to ten rows. Each request reads current data again. If the source changes, repeat the check from the first page. A single scan covers at most 400 source rows and may stop earlier at a response size limit. **Partial** means that records are missing. Split the date range into shorter, non-overlapping intervals. For one invoice with too many allocations, check the original.
- **Empty** refers to this filter and page. A missing tax value is unknown. Tax credits can be negative. A refund on a Charge and an invoice allocation answer different questions.
- **Forbidden** means the selected read was refused. Check just that grant. If the key expired, disconnect it, expire it in Stripe, then connect a newly authorized key for the same account. Recheck every Area. Use a separate connection and resource for a different sandbox.
- For an offline host or an unavailable service, restore connectivity and recheck the original object. For rate limits, wait at least the reported number of seconds. Do not infer a zero balance from any of these outcomes.

## Verify and retire

In an approved, dedicated sandbox, compare a two-payment invoice, a zero-decimal currency, a failed attempt followed by success, a refund amount and automatic collection against Dashboard. Include one denied allocation read. Verify partial and missing data on both clients. Check that confirmed original links stay on the selected sandbox account. Stop if any result is inconsistent.

Disable Area access, disconnect the account and separately expire the key in Stripe. Check that old bindings cannot read again, including on a paired client. Confirm that no other sandbox was changed.

This package grants no Agent or model access. Any future Agent use would need separate authorization, appropriate key designation and merchant instructions. Review the [Stripe Apps Agreement](https://stripe.com/legal/apps) for service-provider restrictions. A private team test confers no public listing rights. Check [Stripe distribution and review requirements](https://docs.stripe.com/stripe-apps/distribution-options) separately from Aides catalog approval.
