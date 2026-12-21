# Design: BFCL V4 tool-use evidence

Status: Draft

## Current system

Sprint 2 defines `BenchmarkEvidence`, a pinned LiveBench 2.0 adapter, alias mapping and category-only shadow scoring. Sprint 3 serves a frozen LiveBench snapshot at `/research/benchmark-evidence` and exposes exact JSON data.

## Proposed change

Add a BFCL adapter that reads the official CSV at `https://gorilla.cs.berkeley.edu/data_overall.csv`, whose row identity is the `Model` column. Parse each available category independently: Non-Live AST Acc and its detailed AST categories; Live Acc and detailed AST categories; Multi Turn Acc and its subcategories; Web Search Acc and subcategory; Memory Acc and subcategories; Relevance Detection; Irrelevance Detection; and Format Sensitivity metrics. Keep values as source percentages. Exclude `Overall Acc`, rank, cost and latency from composite evidence. Mark run configurations as BFCL V4 and release/update `20260412`, the official page's stated update date.

A CLI will support `--source bfcl` and export all category rows. Mapping uses only existing normalized aliases; unmatched rows are retained. A static committed snapshot powers a separate BFCL view on the research surface, with source update date and a visible freshness note. Data pages will not combine benchmark families into one score.

## Interfaces and trust boundaries

The CSV is untrusted public data. Use bounded HTTP fetch and CSV size/time limits, required headers, percentage validation, duplicate conflict detection, and zod evidence validation. Do not execute or interpret any CSV content. Store public scores, model labels, source URLs, release metadata, and retrieval timestamps only.

## Compatibility and migration

No schema migration is needed. No existing score field, route behavior, production benchmark calculation, or router changes. Existing LiveBench CLI behavior remains the default. BFCL is an opt-in source and its categories remain separate by source slug.

## Risks and decisions

BFCL's official page reports 2026-04-12 as its latest update, so it is older than the 2026-12-20 project date and must be labeled accordingly. Model IDs can refer to a tool-calling mode (e.g. `(FC)`) or prompt mode, and results may depend on benchmark version, evaluator and method; preserve all raw labels and protocol metadata. Category metrics differ and must not be averaged together blindly. No statistical intervals are inferred where the source does not provide them.
