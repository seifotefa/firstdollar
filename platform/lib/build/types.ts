/**
 * Step 4 (Build it): the product the creator is writing, kept on the profile
 * under `build`. Platform only; the model never reads it.
 */

import type { JSONContent } from "@tiptap/react";
import type { FormatId } from "./formats";

/** The product being built, copied from the model's ticket when the build started. */
export type BuildProduct = {
  name: string;
  /** Model product type (download, course, meeting, webinar, community, membership). */
  type: string;
  price: number | null;
  thesis?: string | null;
  target_segment?: string | null;
  /** The model's rank for this product when the build started. */
  rank?: number;
};

export type BuildDoc = {
  product: BuildProduct;
  format: FormatId;
  cover: { title: string; subtitle: string; author: string };
  /** The editor's document (TipTap JSON). Null until the editor first loads `initial_html`. */
  doc: JSONContent | null;
  /** The starting structure as HTML, read once by the editor. */
  initial_html?: string;
  /** How the first structure was made. */
  started_from: "template" | "outline";
  created_at: string;
  updated_at: string;
};
