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
export function Brand({ size = 25 }: { size?: number }) {
  return (
    <div className="brand" style={{ fontSize: size }}>
      <span className="brandmark">i</span>
      <span>iZhinga<i>.</i></span>
    </div>
  );
}
