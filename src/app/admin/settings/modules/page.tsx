import { requirePermission } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { Card, PageHeader } from "@/components/admin/ui";
import FormShell from "@/components/admin/store/FormShell";
import { Toggle } from "@/components/admin/store/inputs";
import { saveModules } from "@/app/actions/admin/settings";

export const metadata = { title: "Modules" };

const MODULES = [
  { key: "conditionGrading", label: "Condition grading", help: "Used/refurbished condition grades, evidence, savings vs new, and the /grading guide. Off = every offer is sold as new." },
  { key: "carePlus", label: "Care+ extended warranty", help: "Optional paid warranty add-on in the buy box, cart and draft orders." },
  { key: "compare", label: "Product compare", help: "Compare toggle on product cards and pages, and the /compare page." },
  { key: "questions", label: "Product questions", help: "Customers ask questions on product pages; answered from Admin → Questions." },
  { key: "giftCards", label: "Gift cards", help: "Gift card redemption at checkout and Admin → Gift cards." },
  { key: "blog", label: "Blog", help: "Blog pages, RSS feed, homepage articles and Admin → Blog." },
  { key: "express", label: "Express delivery", help: "“Express 24h” menu link, homepage banner and the /express listing. Only switch on if you can really deliver the next working day." },
  { key: "pcBuilder", label: "PC builder", help: "Build-your-own configurator at /build (for computer hardware stores)." },
  { key: "tradeIn", label: "Trade-in", help: "Trade-in estimator at /trade-in and Admin → Trade-ins." },
] as const;

export default async function ModulesSettings() {
  await requirePermission("settings");
  const s = await getSettings();
  return (
    <div>
      <PageHeader title="Modules" subtitle="Switch features on or off for this store. Switched-off features disappear from the storefront, menus and sitemap, and their pages return 404." back="/admin/settings" />
      <FormShell action={saveModules}>
        <div className="space-y-5">
          <Card title="Marketplace">
            <Toggle name="marketplace" label="Multi-seller marketplace" help="Independent sellers apply, list offers and get paid out (seller centre, shops, become-a-seller). Off = single store." defaultChecked={s.marketplace.enabled} />
          </Card>
          <Card title="Features">
            <div className="divide-y divide-slate-100">
              {MODULES.map((x) => <Toggle key={x.key} name={x.key} label={x.label} help={x.help} defaultChecked={s.modules[x.key]} />)}
            </div>
          </Card>
        </div>
      </FormShell>
    </div>
  );
}
