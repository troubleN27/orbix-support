"use client";

import { Send, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

import { rewriteDraft, sendReply } from "../actions";

const MODES = ["regenerate", "shorter", "formal", "warmer"] as const;
type Mode = (typeof MODES)[number];

export function ReplyEditor({
  threadId,
  draft,
  channelLabel,
  isSpam,
}: {
  threadId: string;
  draft: string;
  channelLabel: string;
  isSpam: boolean;
}) {
  const t = useTranslations("panel.thread.reply");
  const tErrors = useTranslations("panel.errors");
  const [text, setText] = useState(draft);
  // The last AI text: sending it unchanged is recorded as "draft used as is".
  const [aiText, setAiText] = useState<string | null>(draft || null);
  const [busy, setBusy] = useState<Mode | "send" | null>(null);
  const [, startTransition] = useTransition();

  function rewrite(mode: Mode) {
    setBusy(mode);
    startTransition(async () => {
      const result = await rewriteDraft({ threadId, currentText: text, mode });
      setBusy(null);
      if (result.ok && result.data) {
        setText(result.data);
        setAiText(result.data);
      } else if (!result.ok) {
        toast.error(tErrors(result.error));
      }
    });
  }

  function send() {
    if (!text.trim()) {
      toast.error(t("confirmEmpty"));
      return;
    }
    setBusy("send");
    startTransition(async () => {
      const result = await sendReply({ threadId, text, draftText: aiText });
      setBusy(null);
      if (result.ok) {
        toast.success(t("sent"));
        setText("");
        setAiText(null);
      } else {
        toast.error(tErrors(result.error));
      }
    });
  }

  const disabled = busy !== null;

  return (
    <section aria-labelledby="reply-title" className="rounded-lg border bg-card">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b px-4 py-2.5">
        <h2 id="reply-title" className="text-sm font-semibold">
          {t("title")}
        </h2>
        <span className="text-xs text-muted-foreground">{t("channelHint", { channel: channelLabel })}</span>
      </div>
      <div className="flex flex-col gap-3 p-4">
        {aiText && text === aiText ? (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Sparkles aria-hidden className="size-3.5 text-primary" />
            {t("draftNote")}
          </p>
        ) : null}
        <Textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={t("placeholder")}
          aria-label={t("title")}
          rows={8}
          className={cn("min-h-40", busy && busy !== "send" && "animate-pulse")}
          disabled={disabled}
        />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {MODES.map((mode) => (
              <Button
                key={mode}
                type="button"
                size="sm"
                variant={mode === "regenerate" ? "outline" : "ghost"}
                disabled={disabled || isSpam || (mode !== "regenerate" && !text.trim())}
                onClick={() => rewrite(mode)}
              >
                {mode === "regenerate" ? <Sparkles aria-hidden /> : null}
                {busy === mode ? t("rewriting") : t(mode)}
              </Button>
            ))}
          </div>
          <Button type="button" onClick={send} disabled={disabled || !text.trim()}>
            <Send aria-hidden />
            {busy === "send" ? t("sending") : t("send")}
          </Button>
        </div>
      </div>
    </section>
  );
}
