"use client";

import { useState } from "react";

const LOGO_EXTENSIONS = ["png", "jpg", "svg", "webp"];

function initialsOf(shortName: string | undefined, name: string): string {
  const source = (shortName || name).trim();
  // Short names are usually acronyms ("UNHCR"); otherwise take the first letters of up to two words
  if (shortName && /^[A-Za-z0-9&.-]{2,6}$/.test(source)) return source.slice(0, 3).toUpperCase();
  const words = source.split(/\s+/).filter(Boolean);
  return words
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

/** Organization logo from /logos/{orgKey}.{png,jpg,svg,webp}; falls back to initials. */
export default function OrgLogo({
  orgKey,
  name,
  shortName,
  size = 28,
}: {
  orgKey?: string;
  name: string;
  shortName?: string;
  size?: number;
}) {
  const [extIndex, setExtIndex] = useState(0);
  const failed = !orgKey || extIndex >= LOGO_EXTENSIONS.length;

  if (failed) {
    return (
      <span
        aria-hidden="true"
        className="inline-flex shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white font-semibold text-slate-500 dark:border-slate-600"
        style={{ width: size, height: size, fontSize: Math.max(9, size * 0.36) }}
      >
        {initialsOf(shortName, name)}
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={orgKey}
      src={`/logos/${orgKey}.${LOGO_EXTENSIONS[extIndex]}`}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      onError={() => setExtIndex((i) => i + 1)}
      className="shrink-0 rounded-md border border-slate-200 bg-white object-contain dark:border-slate-600"
      style={{ width: size, height: size }}
    />
  );
}
