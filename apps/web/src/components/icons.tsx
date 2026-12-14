import type { IconType } from "react-icons";
import {
  LuLayoutGrid, LuActivity, LuFileText, LuCirclePlus, LuShieldCheck, LuCalendarDays, LuInbox, LuDatabase, LuUsers,
  LuHistory, LuChartColumn, LuSmartphone, LuLogIn, LuLogOut, LuCheck, LuTriangleAlert, LuClock, LuMapPin,
  LuMusic, LuTag, LuCarFront, LuCloudSun, LuPlane, LuLandmark, LuSiren, LuNewspaper,
} from "react-icons/lu";

const ICONS = {
  overview: LuLayoutGrid, monitoring: LuActivity, items: LuFileText, new: LuCirclePlus, review: LuShieldCheck,
  schedule: LuCalendarDays, inbox: LuInbox, masters: LuDatabase, team: LuUsers, history: LuHistory,
  analytics: LuChartColumn, customer: LuSmartphone, login: LuLogIn, logout: LuLogOut, check: LuCheck,
  events: LuMusic, sales: LuTag, traffic: LuCarFront, weather: LuCloudSun, transit: LuPlane, civic: LuLandmark, security: LuSiren, news: LuNewspaper,
  alert: LuTriangleAlert, clock: LuClock, location: LuMapPin,
} satisfies Record<string, IconType>;

export type IconName = keyof typeof ICONS;

export function Icon({ name }: { name: IconName }) {
  const I = ICONS[name];
  return <I className="ic" aria-hidden="true" />;
}

/** Brand mark + wordmark used in the sidebar and sign-in card. */
export function Brand({ className }: { className?: string }) {
  return (
    <div className={`flex items-center gap-2.5 px-2.5 pt-1.5 pb-3.5 text-2xl font-extrabold tracking-tighter ${className ?? ""}`}>
      <span className="grid size-8 place-items-center rounded-xl bg-gradient-to-br from-brand-blue via-brand-purple to-brand-pink text-xl font-black text-white">i</span>
      <span>iZhinga<i className="text-brand-pink not-italic">.</i></span>
    </div>
  );
}
