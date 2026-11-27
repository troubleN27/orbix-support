"use client";

import { useEffect, useRef } from "react";

import { markOpened } from "../actions";

/** Moves a new thread to "In progress" once the manager opens it. */
export function MarkOpened({ threadId }: { threadId: string }) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    void markOpened({ threadId });
  }, [threadId]);
  return null;
}
