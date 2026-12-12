import {
  Award,
  Briefcase,
  Calculator,
  CalendarDays,
  ChartColumnIncreasing,
  ClipboardList,
  FileText,
  LayoutDashboard,
  Receipt,
  ScanBarcode,
  Settings,
  UserRound,
  Users,
  UsersRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export type PageKey =
  | "tableau-de-bord"
  | "pointage-presence"
  | "conges"
  | "finances"
  | "caisse-paiements"
  | "rapports-mensuels"
  | "mon-compte"
  | "admin-dashboard"
  | "admin-employes"
  | "admin-departements"
  | "admin-scan"
  | "admin-pointages"
  | "admin-conges"
  | "admin-salaires"
  | "admin-base-salaires"
  | "admin-primes"
  | "admin-calcul-primes"
  | "admin-ordres"
  | "admin-rapports"
  | "admin-parametres";

/** Staff assigned to Finance / Finances department. */
export function isFinanceDepartment(department?: string | null) {
  const d = (department ?? "").trim().toLowerCase();
  return d.includes("finance");
}

export type NavLink = {
  key: string;
  label: string;
  href: string;
  description?: string;
  icon: LucideIcon;
  pageKey?: PageKey;
};

export const EMPLOYEE_PAGES: NavLink[] = [
  {
    key: "tableau-de-bord",
    label: "Tableau de bord",
    href: "/employe/tableau-de-bord",
    description: "Pointage du jour, solde congés et retards",
    icon: LayoutDashboard,
    pageKey: "tableau-de-bord",
  },
  {
    key: "pointage-presence",
    label: "Pointage & Présence",
    href: "/employe/pointage-presence",
    description: "Historique des entrées/sorties et retards",
    icon: ClipboardList,
    pageKey: "pointage-presence",
  },
  {
    key: "conges",
    label: "Congés",
    href: "/employe/conges",
    description: "Solde annuel, demandes et historique",
    icon: CalendarDays,
    pageKey: "conges",
  },
  {
    key: "finances",
    label: "Finances",
    href: "/employe/finances",
    description: "Salaires, primes et demandes de paiement",
    icon: Wallet,
    pageKey: "finances",
  },
  {
    key: "caisse-paiements",
    label: "Caisse / Paiements",
    href: "/employe/caisse-paiements",
    description: "Régler les demandes validées par l'admin",
    icon: Wallet,
    pageKey: "caisse-paiements",
  },
  {
    key: "rapports-mensuels",
    label: "Rapports mensuels",
    href: "/employe/rapports-mensuels",
    description: "Rapports et évaluations du manager",
    icon: FileText,
    pageKey: "rapports-mensuels",
  },
  {
    key: "mon-compte",
    label: "Mon compte",
    href: "/employe/mon-compte",
    description: "Profil et mot de passe",
    icon: UserRound,
    pageKey: "mon-compte",
  },
];

export type NavSection = {
  id: string;
  label: string | null;
  links: NavLink[];
};

/** Admin sidebar order: dashboard, settings, vacation, salaries & primes, statistics. */
export const ADMIN_NAV_SECTIONS: NavSection[] = [
  {
    id: "dashboard",
    label: null,
    links: [
      {
        key: "admin-dashboard",
        label: "Tableau de bord",
        href: "/admin/tableau-de-bord",
        icon: LayoutDashboard,
      },
    ],
  },
  {
    id: "settings",
    label: "Paramétrage",
    links: [
      {
        key: "admin-employes",
        label: "Employés",
        href: "/admin/employes",
        icon: Users,
      },
      {
        key: "admin-departements",
        label: "Postes",
        href: "/admin/postes",
        icon: Briefcase,
      },
      {
        key: "admin-parametres",
        label: "Paramètres",
        href: "/admin/parametres",
        icon: Settings,
      },
    ],
  },
  {
    id: "vacation",
    label: "Congés & pointage",
    links: [
      {
        key: "admin-scan",
        label: "Scan pointage",
        href: "/scan",
        icon: ScanBarcode,
      },
      {
        key: "admin-pointages",
        label: "Pointages & Retards",
        href: "/admin/pointages-et-retards",
        icon: ClipboardList,
      },
      {
        key: "admin-conges",
        label: "Gestion des congés",
        href: "/admin/gestion-conges",
        icon: CalendarDays,
      },
    ],
  },
  {
    id: "salaries-primes",
    label: "Salaires & primes",
    links: [
      {
        key: "admin-base-salaires",
        label: "Salaire de base",
        href: "/admin/salaire-de-base",
        description: "Calcul du salaire de base selon la grille Excel",
        icon: Calculator,
        pageKey: "admin-base-salaires",
      },
      {
        key: "admin-salaires",
        label: "Salaires",
        href: "/admin/salaires",
        icon: Wallet,
      },
      {
        key: "admin-calcul-primes",
        label: "Calcul des primes",
        href: "/admin/calcul-primes",
        icon: Calculator,
      },
      {
        key: "admin-primes",
        label: "Primes",
        href: "/admin/primes",
        icon: Award,
      },
      {
        key: "admin-ordres",
        label: "Ordres de paiement",
        href: "/admin/ordres-de-paiement",
        icon: Receipt,
      },
    ],
  },
  {
    id: "statistics",
    label: "Statistiques",
    links: [
      {
        key: "admin-employee-statistics",
        label: "Statistiques employés",
        href: "/admin/statistiques-employes",
        icon: UsersRound,
      },
      {
        key: "admin-rapports",
        label: "Rapports mensuels",
        href: "/admin/rapports-mensuels",
        icon: FileText,
      },
      {
        key: "admin-rapports-statistiques",
        label: "Statistiques des rapports",
        href: "/admin/rapports-statistiques",
        icon: ChartColumnIncreasing,
      },
    ],
  },
];

export const ADMIN_PAGES: NavLink[] = ADMIN_NAV_SECTIONS.flatMap(
  (section) => section.links
);

/** Pages assignable in the permissions UI. */
export const APP_PAGES = [
  ...EMPLOYEE_PAGES.filter((page) => page.pageKey !== "caisse-paiements"),
  ...ADMIN_PAGES,
];

export function getPageByKey(key: string) {
  return [...EMPLOYEE_PAGES, ...ADMIN_PAGES].find((page) => page.key === key);
}

export function canAccessPage(
  allowedPages: string[] | undefined,
  pageKey: PageKey,
  role?: "admin" | "employee",
  department?: string | null
) {
  if (role === "admin") return true;
  if (pageKey === "tableau-de-bord" || pageKey === "mon-compte") return true;
  if (pageKey === "caisse-paiements") {
    return isFinanceDepartment(department);
  }
  return Boolean(allowedPages?.includes(pageKey));
}

export function getDefaultHref(role: "admin" | "employee") {
  return role === "admin"
    ? "/admin/tableau-de-bord"
    : "/employe/tableau-de-bord";
}
