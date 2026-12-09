"use client";

import { Select } from "@/components/ui/select";
import { useRouter } from "@/i18n/navigation";

export type QueryFilter = {
  name: string;
  label: string;
  options: { value: string; label: string }[];
  value: string;
  /** The option that means "no filter"; it's left out of the URL. */
  defaultValue: string;
};

/**
 * A row of select filters for a portal list (slice 7.1). Each change replaces
 * the query and goes back to the first page; the server reads the query
 * again, so the page and the URL always agree.
 */
export function QueryFilters({ path, filters, columns = 3 }: { path: string; filters: QueryFilter[]; columns?: 2 | 3 | 4 }) {
  const router = useRouter();
  const go = (name: string, value: string) => {
    const params = new URLSearchParams();
    for (const filter of filters) {
      const next = filter.name === name ? value : filter.value;
      if (next && next !== filter.defaultValue) params.set(filter.name, next);
    }
    const query = params.toString();
    router.replace(query ? `${path}?${query}` : path);
  };
  const grid = { 2: "md:grid-cols-2", 3: "md:grid-cols-3", 4: "md:grid-cols-2 lg:grid-cols-4" }[columns];
  return (
    <div className={`grid gap-4 ${grid}`}>
      {filters.map((filter) => (
        <Select
          key={filter.name}
          label={filter.label}
          name={filter.name}
          options={filter.options}
          value={filter.value}
          onValueChange={(value) => value && go(filter.name, value)}
        />
      ))}
    </div>
  );
}
