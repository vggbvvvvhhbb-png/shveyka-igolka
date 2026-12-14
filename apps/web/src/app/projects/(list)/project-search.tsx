"use client";

import { useId, useState, useEffect } from "react";
import { inputCls } from "@/components/ui";

export function ProjectSearch({
  initialParams,
}: {
  initialParams: { sort?: string; page?: string; q?: string };
}) {
  const searchId = useId();
  const [searchQ, setSearchQ] = useState(initialParams.q ?? "");

  // Debounced search (300ms) to match FabricFilters behavior
  useEffect(() => {
    const timer = setTimeout(() => {
      const searchParams = new URLSearchParams(window.location.search);
      if (searchQ) {
        searchParams.set("q", searchQ);
      } else {
        searchParams.delete("q");
      }
      searchParams.delete("page");
      window.location.href = `/projects?${searchParams.toString()}`;
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQ]);

  return (
    <div className="flex-1 min-w-[12rem]">
      <label htmlFor={searchId} className="sr-only">
        Поиск по названию
      </label>
      <input
        id={searchId}
        type="search"
        value={searchQ}
        onChange={(e) => setSearchQ(e.currentTarget.value)}
        placeholder="Найти проект…"
        className={inputCls}
      />
    </div>
  );
}
