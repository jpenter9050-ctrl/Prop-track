interface WebMcpToolContent {
  type: 'text';
  text: string;
}

interface WebMcpToolResult {
  content: WebMcpToolContent[];
  isError?: boolean;
}

interface WebMcpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  execute: (args?: Record<string, unknown>) => Promise<WebMcpToolResult> | WebMcpToolResult;
}

interface ModelContextLike {
  registerTool?: (tool: WebMcpToolDefinition) => unknown;
}

declare global {
  interface Navigator {
    modelContext?: ModelContextLike;
  }
  interface Window {
    __proptrackWebMcpRegistered?: boolean;
  }
}

export const PROPTRACK_PUBLIC_ORIGIN = 'https://prop.bookflats.in';

export const PROPTRACK_PUBLIC_OVERVIEW = {
  name: 'PropTrack — Real Estate Broker CRM',
  url: `${PROPTRACK_PUBLIC_ORIGIN}/`,
  parentDomain: 'https://bookflats.in/',
  category: 'Real Estate Broker CRM (Web App & Installable Android PWA)',
  androidPackageId: 'com.proptrack.crm',
  authentication: 'Verified Google Sign-In required to access private broker records.',
  capabilities: [
    'Seller and Buyer lead management for Apartment, Villa, Plot, and Commercial properties',
    'Smart buyer-seller matching by property type, deal type, location, BHK configuration, and budget',
    'Site visit reminders with broker WhatsApp alerts, Google Calendar links, and .ics calendar alarms',
    'Append-only follow-up timeline for calls, visits, WhatsApp messages, and notes',
    'Brokerage commission tracking, CSV export, and JSON backup/restore',
    'Self-service broker account and data deletion',
  ],
  pages: {
    home: `${PROPTRACK_PUBLIC_ORIGIN}/`,
    about: `${PROPTRACK_PUBLIC_ORIGIN}/about`,
    support: `${PROPTRACK_PUBLIC_ORIGIN}/support`,
    privacyPolicy: `${PROPTRACK_PUBLIC_ORIGIN}/privacy-policy`,
    terms: `${PROPTRACK_PUBLIC_ORIGIN}/terms`,
    refundPolicy: `${PROPTRACK_PUBLIC_ORIGIN}/refund-policy`,
    llmsTxt: `${PROPTRACK_PUBLIC_ORIGIN}/llms.txt`,
    llmsFullTxt: `${PROPTRACK_PUBLIC_ORIGIN}/llms-full.txt`,
    markdownOverview: `${PROPTRACK_PUBLIC_ORIGIN}/index.md`,
    sitemap: `${PROPTRACK_PUBLIC_ORIGIN}/sitemap.xml`,
    mcpServerCard: `${PROPTRACK_PUBLIC_ORIGIN}/.well-known/mcp/server-card.json`,
  },
} as const;

export const PROPTRACK_BROKER_PACKAGES = [
  {
    id: 'trial_60d',
    cycle: 'trial',
    name: '60-Day Free Trial',
    priceInr: 0,
    durationDays: 60,
    billingNote: 'One-time free trial per verified Google account',
    features: [
      'Full CRM access for seller and buyer leads',
      'Smart BHK buyer-seller matching',
      'Site visit reminders and WhatsApp alerts',
      'CSV export and JSON backup/restore',
    ],
  },
  {
    id: 'pro_6m',
    cycle: '6m',
    name: 'Pro 6 Months',
    priceInr: 1200,
    durationDays: 180,
    billingNote: 'Owner-verified UPI payment',
    features: [
      'Full CRM access for 180 days',
      'Unlimited seller and buyer leads within account quota',
      'Smart BHK buyer-seller matching & follow-up timelines',
      'Priority WhatsApp support',
    ],
  },
  {
    id: 'pro_1y',
    cycle: '1y',
    name: 'Pro 1 Year',
    priceInr: 2200,
    durationDays: 365,
    billingNote: 'Owner-verified UPI payment (best value)',
    features: [
      'Full CRM access for 365 days',
      'Unlimited seller and buyer leads within account quota',
      'Smart BHK buyer-seller matching & follow-up timelines',
      'Priority WhatsApp support',
    ],
  },
] as const;

export const PROPTRACK_SUPPORT_CONTACT = {
  businessName: 'PropTrack',
  email: 'jpenter9050@gmail.com',
  mailtoUrl: 'mailto:jpenter9050@gmail.com',
  telephone: '+91 70392 49050',
  telUrl: 'tel:+917039249050',
  whatsappUrl: 'https://wa.me/917039249050',
  supportPageUrl: `${PROPTRACK_PUBLIC_ORIGIN}/support`,
  aboutPageUrl: `${PROPTRACK_PUBLIC_ORIGIN}/about`,
  languages: ['English', 'Hindi'],
} as const;

const PUBLIC_PAGE_ROUTES = {
  about: '/about',
  support: '/support',
  'privacy-policy': '/privacy-policy',
  terms: '/terms',
  'refund-policy': '/refund-policy',
  'llms.txt': '/llms.txt',
  'index.md': '/index.md',
  sitemap: '/sitemap.xml',
} as const;

type PublicPageKey = keyof typeof PUBLIC_PAGE_ROUTES;

function formatJsonResult(payload: unknown, isError = false): WebMcpToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    ...(isError ? { isError: true } : {}),
  };
}

export function registerPropTrackWebMcpTools(): void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return;
  }
  if (window.__proptrackWebMcpRegistered) {
    return;
  }
  const registerTool = navigator.modelContext?.registerTool;
  if (typeof registerTool !== 'function') {
    return;
  }

  const tools: WebMcpToolDefinition[] = [
    {
      name: 'get_proptrack_overview',
      description:
        'Returns public overview details for PropTrack Real Estate Broker CRM, including key capabilities, authentication model, Android PWA info, and public page links.',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      execute: async () => formatJsonResult(PROPTRACK_PUBLIC_OVERVIEW),
    },
    {
      name: 'list_broker_packages',
      description:
        'Lists PropTrack broker subscription packages in INR (60-Day Free Trial, Pro 6 Months, Pro 1 Year). Optionally filter by billing cycle.',
      inputSchema: {
        type: 'object',
        properties: {
          billing_cycle: {
            type: 'string',
            enum: ['all', 'trial', '6m', '1y'],
            description: 'Filter packages by billing cycle (defaults to "all").',
          },
        },
        additionalProperties: false,
      },
      execute: async (args) => {
        const cycle = typeof args?.billing_cycle === 'string' ? args.billing_cycle : 'all';
        if (cycle !== 'all' && cycle !== 'trial' && cycle !== '6m' && cycle !== '1y') {
          return formatJsonResult(
            { error: 'Invalid billing_cycle. Expected one of: all, trial, 6m, 1y.' },
            true
          );
        }
        const packages =
          cycle === 'all'
            ? PROPTRACK_BROKER_PACKAGES
            : PROPTRACK_BROKER_PACKAGES.filter((pkg) => pkg.cycle === cycle);
        return formatJsonResult({ currency: 'INR', packages });
      },
    },
    {
      name: 'get_support_contact',
      description:
        'Returns official PropTrack support contact channels (email, telephone, WhatsApp URL, support page URL, and supported languages).',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      execute: async () => formatJsonResult(PROPTRACK_SUPPORT_CONTACT),
    },
    {
      name: 'open_public_page',
      description:
        'Resolves and optionally navigates to a public PropTrack page (about, support, privacy-policy, terms, refund-policy, llms.txt, index.md, or sitemap).',
      inputSchema: {
        type: 'object',
        properties: {
          page: {
            type: 'string',
            enum: Object.keys(PUBLIC_PAGE_ROUTES),
            description: 'Public page identifier to open.',
          },
          navigate: {
            type: 'boolean',
            description: 'If true, navigates the current browser tab to the page.',
          },
        },
        required: ['page'],
        additionalProperties: false,
      },
      execute: async (args) => {
        const pageKey = typeof args?.page === 'string' ? args.page : '';
        if (!Object.prototype.hasOwnProperty.call(PUBLIC_PAGE_ROUTES, pageKey)) {
          return formatJsonResult(
            {
              error: `Unknown page "${pageKey.slice(0, 64)}". Expected one of: ${Object.keys(PUBLIC_PAGE_ROUTES).join(', ')}.`,
            },
            true
          );
        }
        const route = PUBLIC_PAGE_ROUTES[pageKey as PublicPageKey];
        const absoluteUrl = `${PROPTRACK_PUBLIC_ORIGIN}${route}`;
        if (args?.navigate === true) {
          window.location.assign(route);
        }
        return formatJsonResult({
          page: pageKey,
          route,
          url: absoluteUrl,
          navigated: args?.navigate === true,
        });
      },
    },
  ];

  let registeredAny = false;
  for (const tool of tools) {
    try {
      registerTool.call(navigator.modelContext, tool);
      registeredAny = true;
    } catch {
      // Ignore duplicate registration or unsupported host errors gracefully.
    }
  }

  if (registeredAny) {
    window.__proptrackWebMcpRegistered = true;
  }
}
