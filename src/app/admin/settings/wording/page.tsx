import { requirePermission } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { PageHeader } from "@/components/admin/ui";
import FormShell from "@/components/admin/store/FormShell";
import WordingEditor from "@/components/admin/store/WordingEditor";
import { saveWording } from "@/app/actions/admin/settings";
import { dictLeaves } from "@/lib/dictPaths";
import en from "@/i18n/en";
import ar from "@/i18n/ar";

export const metadata = { title: "Wording" };

export default async function WordingSettings() {
  await requirePermission("settings");
  const s = await getSettings();
  const enL = dictLeaves(en), arL = dictLeaves(ar);
  const rows = Object.keys(enL).map((path) => ({ path, en: enL[path], ar: arL[path] ?? "" }));
  return (
    <div>
      <PageHeader title="Wording" subtitle="Override any storefront text. Leave a box empty to use the default. Write {store} to insert the store name." back="/admin/settings" />
      <FormShell action={saveWording}>
        <WordingEditor rows={rows} initial={s.copy ?? {}} />
      </FormShell>
    </div>
  );
}
