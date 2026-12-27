# Stripe for Aides

[简体中文](README.zh-Hans.md) · [Sandbox access](docs/access.md)

## Overview

Reconcile sandbox payments and open invoices, review subscriptions and check overdue balances by currency in Stripe. Use this read-only component with synthetic records in a dedicated sandbox. It cannot charge a customer, issue a refund, send a reminder or cancel a subscription.

## Features

- Filter PaymentIntents, open invoices and subscriptions by creation date, currency and status. Use a payment ID to compare failed attempts, captured amounts and refunds. Check a subscription’s status and whether it will end at the close of its billing period.
- Review outstanding balances by currency. Only an open invoice sent for payment with a positive balance and a due time in the past counts as overdue. Automatic collection appears separately.
- Match paid [Invoice Payments](https://docs.stripe.com/api/invoice-payment/list) to the amount paid on one open invoice. An incomplete scan leaves the total and match unknown. Check differences against the original in the sandbox Dashboard.
- The optional widget shows overdue counts and balances separately for each currency. The Skill explains how to check partial payments on the native page. It has no access to your results.

## Getting started

1. Have your sandbox administrator verify the [account and read permissions](docs/access.md). Start with just invoices. Keep customer information, credentials and identifiers out of Chat.
2. In **Settings → Accounts**, select Stripe. Enter a distinctive name, the sandbox account ID and the dedicated restricted sandbox key in the secure account form. Select `invoices.read`. Add `allocations.read` if you want to check individual payments against invoices.
3. In the intended Area, enable Stripe, select that connection and use the **same sandbox account ID** as the only resource. Allow native display and your chosen reads. Check the account on the host or paired client before approving a request.
4. Open **Stripe sandbox reconciliation**. Set **Created from**, **Created through** and **Currency**. Choose **Show overdue balances** for totals. Leave dates blank for the last 30 UTC days including today, or specify up to 366 days ending today or earlier. Both dates are inclusive and filter **creation time**. A narrow period can omit invoices created earlier that fell due recently. Use three-letter currency codes or leave currency blank to include all.
5. For details, enter a PaymentIntent ID (`pi_`) under **Charge attempts and refunds** or an open invoice ID (`in_`) under **Invoice payments**. You can also fill the ID from a current result when both reads are authorized. Run the detail check separately. It covers that object across dates. Follow the next page number when available. Return to page 1 after changing the list, filters or ID.

On the Dashboard, open **Edit widgets** and choose **Stripe overdue invoices**. The small preview shows the overdue count. The medium and large previews also show balances by currency. Medium is the default. All previews use fictional figures and work offline.

In Area Settings, use the same sandbox account and connection as the Stripe view. Allow the overdue summary with invoice read access. Select **Check overdue invoices** to see the check time and the counts and unpaid balances for each currency. Balances use integer minor units. The widget includes only invoices created in the last 30 UTC days including today. An older invoice that fell due yesterday is outside this window.

Select the heading after a check to review the same period in Stripe. To inspect invoices, allow the invoice list separately, verify the account, dates and overdue filter, then run the query. For a partial result, narrow the creation period. A partial scan with no matches cannot establish that nothing is overdue. The widget never refreshes automatically or displays invoice IDs.

## Examples

**“Find invoices that are partially paid and still overdue.”** In the Stripe sandbox, choose **Invoice filter** → **Partially paid and overdue** → **Show open invoices**. The UTC range covers invoice creation dates. Reset the list page to 1 after changing filters. On the same page, enter the invoice ID and use **Check allocations** from page 1. Only paid allocations count. Incomplete results leave the comparison unknown. The Skill gives directions only. Keep all identifiers and results on the native page.

For example, two JPY payments of 600 and 400 match a paid amount of 1,000 on a JPY 3,000 invoice. The remaining balance is JPY 2,000. A failed attempt contributes nothing. All amounts are integers in the currency’s smallest unit. JPY 100 means 100 yen and USD 100 means one dollar. Read gross receipts, refunded amounts, taxes and balances separately. Adding an invoice payment to its PaymentIntent counts the same money twice. Fees, payouts and net settlement are outside this report.

## Requirements

Use Aides 0.8.6 or later with presentation 4, service v1, ecosystemServices v2, serviceGroups v1, widgetPresentation v1 and the reviewed Stripe adapter on both endpoints. Upgrade an incompatible client or host first. Public release requires separate approval. The package contains no account or API key.

The workspace host needs internet access to Stripe and permission to read its own sandbox account. The component requires no purchase or paid upgrade. The merchant controls sandbox access and any applicable provider charges. Never use a production account or a full-access key.

## Permissions

The workspace host sends authenticated read requests to Stripe. It verifies the account before each query. Filters, object IDs and paging information stay within the authorized flow. Confirm the account and object before opening a Dashboard link. The browser needs its own authorized Stripe session.

Results are for native display only. No model access, retention of transaction records, indexing, training, forwarding, notification or scheduled sync is requested. The host stores the account connection separately until disconnected. To stop access, disable the Area source, disconnect under **Settings → Accounts** and expire the dedicated key separately in Stripe. Removing the component leaves Stripe records intact. Review every binding again before reconnecting.

If the results are partial, narrow the time window. If access is denied, review the relevant grant and key without broadening unrelated permissions. Wait the stated time after a rate limit. A failed or missing read says nothing about the amount owed. See [access and troubleshooting](docs/access.md).

## Development

Use Node.js 24.12 or later. Set AIDES_COMPONENT_CLI to the absolute path of cli/index.mts in the [pinned tools checkout](https://github.com/Aides-Project/components/tree/62a415fbe88026cf3556d43ffaf778fe7aac7020). Use the CLI and SDK from that same revision. Before installation, check that `inspect` lists service v1, ecosystemServices v2 and serviceGroups v1 under hostRequirements.

~~~sh
node --test test/*.test.mjs
node "$AIDES_COMPONENT_CLI" inspect
node "$AIDES_COMPONENT_CLI" validate
node "$AIDES_COMPONENT_CLI" locales
node "$AIDES_COMPONENT_CLI" test component test/fixtures/contracts.json
node "$AIDES_COMPONENT_CLI" publication check
node "$AIDES_COMPONENT_CLI" publication check --version 1.0.0
node "$AIDES_COMPONENT_CLI" package component dist
node "$AIDES_COMPONENT_CLI" verify dist/stripe-1.0.0.zip dist/stripe-1.0.0.zip.sha256
~~~

With AIDES_DEBUG_SERVER set to the absolute debug AidesServer path, run the isolated archive test. It uses two temporary client identities, synthetic credentials and a fresh loopback workspace. It makes no Stripe API requests.

~~~sh
node "$AIDES_COMPONENT_CLI" inspect dist/stripe-1.0.0.zip
node test/isolated.mjs dist/stripe-1.0.0.zip
~~~

Check both languages and normal, empty, error and denied states on the debug desktop. Keep only component/ in the ZIP. In a separately authorized sandbox, compare results to the Dashboard using the [verification checklist](docs/access.md). Keep the previous installation if an upgrade fails. Recheck disabled reads and the selected resource after reinstalling.

## Contributing

Follow the [contribution guide](CONTRIBUTING.md). Use synthetic data for tests, reports and screenshots. Update both languages and the [changelog](CHANGELOG.md).

## License

[MIT](LICENSE). Stripe data and services remain subject to their own terms.
