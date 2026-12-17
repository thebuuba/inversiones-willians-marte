export type EntityIdMap = Record<string, Record<string, string>>;

const PATH_ENTITY_TYPES: Record<string, string> = {
  clients: 'clients',
  loans: 'loans',
  payments: 'payments',
  'investor-payments': 'investorPayments',
  'investor-investments': 'investorInvestments',
  investors: 'investors',
  documents: 'documents',
  requests: 'loanRequests',
  'loan-requests': 'loanRequests',
  'loan-products': 'loanProducts',
  tasks: 'tasks',
};

const FIELD_ENTITY_TYPES: Record<string, string> = {
  client: 'clients',
  loan: 'loans',
  payment: 'payments',
  investorPayment: 'investorPayments',
  investment: 'investorInvestments',
  investorInvestment: 'investorInvestments',
  investor: 'investors',
  document: 'documents',
  request: 'loanRequests',
  loanRequest: 'loanRequests',
  product: 'loanProducts',
  loanProduct: 'loanProducts',
  task: 'tasks',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function entityTypeForField(key: string): string | undefined {
  if (!/(?:Id|_id)$/.test(key)) return undefined;
  const singular = key.replace(/_id$/i, '').replace(/Id$/, '');
  return FIELD_ENTITY_TYPES[singular];
}

export function inferEntityTypeFromPath(path: string): string | undefined {
  const pathname = path.split('?')[0] ?? '';
  for (const segment of pathname.split('/')) {
    const entityType = PATH_ENTITY_TYPES[segment.toLowerCase()];
    if (entityType) return entityType;
  }
  return undefined;
}

export function remapPathIds(path: string, idMap: EntityIdMap): string {
  const queryIndex = path.indexOf('?');
  const pathname = queryIndex === -1 ? path : path.slice(0, queryIndex);
  const query = queryIndex === -1 ? '' : path.slice(queryIndex);

  let currentEntityType: string | undefined;
  const remappedPath = pathname
    .split('/')
    .map((segment) => {
      const entityType = PATH_ENTITY_TYPES[segment.toLowerCase()];
      if (entityType) {
        currentEntityType = entityType;
        return segment;
      }
      if (!currentEntityType) return segment;
      return idMap[currentEntityType]?.[segment] ?? segment;
    })
    .join('/');

  return `${remappedPath}${query}`;
}

export function remapBodyIds<T>(body: T, idMap: EntityIdMap): T {
  return remapValue(body, idMap) as T;
}

function remapValue(value: unknown, idMap: EntityIdMap): unknown {
  if (Array.isArray(value)) return value.map((entry) => remapValue(entry, idMap));
  if (!isRecord(value)) return value;

  const result: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    const entityType = entityTypeForField(key);
    if (entityType && (typeof entry === 'string' || typeof entry === 'number')) {
      const mappedId = idMap[entityType]?.[String(entry)];
      if (mappedId !== undefined) {
        result[key] =
          typeof entry === 'number' && /^\d+$/.test(mappedId) ? Number(mappedId) : mappedId;
        continue;
      }
    }
    result[key] = remapValue(entry, idMap);
  }
  return result;
}
