# One job for each Gems & Grinds answer

## Decision

Keep the item identity fix from 5b3154e. It answers which pairs need scoring.
The remaining duplication starts one layer higher. Each disclosure reconciles
the entire answer, launches a worker and can publish over the other disclosure's
newer result. Deduplicating worker calls alone would leave two publishers and
two cancellation decisions.

## Implementation

1. Reproduce the duplicate work with both disclosures open and a held live
   update. Count craft requests for a single changed rune.
2. Give each existing answer memory ownership of reconciliation, Calculate,
   progress, cancellation, failure and publication. Keep the box and What's
   missing independent. Keep the existing worker protocol and domain scoring.
3. Match readers by the scoring question and the account snapshot. A different
   roll must never see another roll's progress. Closing one matching view
   releases only its interest. Both stop buttons address the same box job.
   A newer request or an account reset invalidates late replies.
4. Publish one complete answer. Preserve it through cancellation or failure,
   suppress automatic retries on the same input and allow an explicit retry.
   Apply quantity changes and removals without a worker.
5. Verify worker counts, shared status, stable rankings, cancellation, differing
   questions and account changes. Run the craft checks, typecheck, lint, build
   and Playwright suite on localhost.
