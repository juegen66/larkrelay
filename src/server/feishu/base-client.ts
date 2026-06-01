import { getFeishuUserAccessToken } from "./oauth";

const FEISHU_BASE = "https://open.feishu.cn/open-apis";
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

type FeishuApiResponse<T = unknown> = {
  code: number;
  msg: string;
  data?: T;
};

type SearchResponse = {
  has_more?: boolean;
  page_token?: string;
  docs_entities?: FeishuBaseSearchResult[];
};

type FeishuBaseSearchResult = {
  docs_token?: string;
  obj_token?: string;
  title?: string;
  url?: string;
  docs_type?: string;
  owner_id?: string;
  latest_modify_time?: string;
};

type TableListResponse = {
  has_more?: boolean;
  page_token?: string;
  items?: FeishuBaseTable[];
};

type FeishuBaseTable = {
  table_id?: string;
  name?: string;
  revision?: number;
};

type FieldListResponse = {
  has_more?: boolean;
  page_token?: string;
  items?: FeishuBaseField[];
};

type FeishuBaseField = {
  field_id?: string;
  field_name?: string;
  type?: number;
  property?: unknown;
  is_primary?: boolean;
  description?: string;
};

type RecordListResponse = {
  has_more?: boolean;
  page_token?: string;
  total?: number;
  items?: FeishuBaseRecord[];
};

type FeishuBaseRecord = {
  record_id?: string;
  fields?: Record<string, unknown>;
  created_by?: unknown;
  created_time?: number;
  last_modified_by?: unknown;
  last_modified_time?: number;
};

type RecordResponse = {
  record?: FeishuBaseRecord;
};

async function feishuUserRequest<T>(
  clerkId: string,
  path: string,
  init?: RequestInit,
) {
  const accessToken = await getFeishuUserAccessToken(clerkId);
  const response = await fetch(`${FEISHU_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json; charset=utf-8",
      ...init?.headers,
    },
  });
  const data = (await response.json()) as FeishuApiResponse<T>;

  if (data.code !== 0) {
    throw new Error(data.msg || `Feishu API failed with code ${data.code}`);
  }

  return data.data as T;
}

function clampPageSize(pageSize: number | undefined) {
  return Math.min(Math.max(pageSize ?? DEFAULT_PAGE_SIZE, 1), MAX_PAGE_SIZE);
}

function withPagination(input: { pageSize?: number; pageToken?: string }) {
  const searchParams = new URLSearchParams();
  searchParams.set("page_size", String(clampPageSize(input.pageSize)));
  if (input.pageToken) {
    searchParams.set("page_token", input.pageToken);
  }

  return searchParams;
}

function encodePathPart(value: string) {
  return encodeURIComponent(value);
}

export async function searchFeishuBases(input: {
  clerkId: string;
  query: string;
  pageSize?: number;
  pageToken?: string;
}) {
  const data = await feishuUserRequest<SearchResponse>(
    input.clerkId,
    "/suite/docs-api/search/object",
    {
      method: "POST",
      body: JSON.stringify({
        search_key: input.query,
        count: Math.min(Math.max(input.pageSize ?? 10, 1), 20),
        offset: 0,
        docs_types: ["bitable"],
        ...(input.pageToken ? { page_token: input.pageToken } : {}),
      }),
    },
  );

  return {
    hasMore: data.has_more ?? false,
    nextPageToken: data.page_token ?? null,
    bases: (data.docs_entities ?? []).map((item) => ({
      appToken: item.docs_token ?? item.obj_token ?? "",
      title: item.title ?? "未命名多维表格",
      type: item.docs_type ?? "bitable",
      url: item.url ?? null,
      ownerId: item.owner_id ?? null,
      latestModifyTime: item.latest_modify_time ?? null,
    })),
  };
}

export async function listFeishuBaseTables(input: {
  clerkId: string;
  appToken: string;
  pageSize?: number;
  pageToken?: string;
}) {
  const searchParams = withPagination(input);
  const data = await feishuUserRequest<TableListResponse>(
    input.clerkId,
    `/bitable/v1/apps/${encodePathPart(input.appToken)}/tables?${searchParams.toString()}`,
  );

  return {
    hasMore: data.has_more ?? false,
    nextPageToken: data.page_token ?? null,
    tables: (data.items ?? []).map((table) => ({
      tableId: table.table_id ?? "",
      name: table.name ?? "未命名数据表",
      revision: table.revision ?? null,
    })),
  };
}

export async function listFeishuBaseFields(input: {
  clerkId: string;
  appToken: string;
  tableId: string;
  pageSize?: number;
  pageToken?: string;
}) {
  const searchParams = withPagination(input);
  const data = await feishuUserRequest<FieldListResponse>(
    input.clerkId,
    `/bitable/v1/apps/${encodePathPart(input.appToken)}/tables/${encodePathPart(
      input.tableId,
    )}/fields?${searchParams.toString()}`,
  );

  return {
    hasMore: data.has_more ?? false,
    nextPageToken: data.page_token ?? null,
    fields: (data.items ?? []).map((field) => ({
      fieldId: field.field_id ?? "",
      name: field.field_name ?? "未命名字段",
      type: field.type ?? null,
      isPrimary: field.is_primary ?? false,
      description: field.description ?? null,
      property: field.property ?? null,
    })),
  };
}

export async function listFeishuBaseRecords(input: {
  clerkId: string;
  appToken: string;
  tableId: string;
  viewId?: string;
  fieldNames?: string[];
  pageSize?: number;
  pageToken?: string;
}) {
  const searchParams = withPagination(input);
  if (input.viewId) {
    searchParams.set("view_id", input.viewId);
  }
  for (const fieldName of input.fieldNames ?? []) {
    searchParams.append("field_names", fieldName);
  }

  const data = await feishuUserRequest<RecordListResponse>(
    input.clerkId,
    `/bitable/v1/apps/${encodePathPart(input.appToken)}/tables/${encodePathPart(
      input.tableId,
    )}/records?${searchParams.toString()}`,
  );

  return toRecordListResult(data);
}

export async function searchFeishuBaseRecords(input: {
  clerkId: string;
  appToken: string;
  tableId: string;
  viewId?: string;
  fieldNames?: string[];
  filter?: unknown;
  sort?: unknown[];
  pageSize?: number;
  pageToken?: string;
}) {
  const data = await feishuUserRequest<RecordListResponse>(
    input.clerkId,
    `/bitable/v1/apps/${encodePathPart(input.appToken)}/tables/${encodePathPart(
      input.tableId,
    )}/records/search`,
    {
      method: "POST",
      body: JSON.stringify({
        page_size: clampPageSize(input.pageSize),
        ...(input.pageToken ? { page_token: input.pageToken } : {}),
        ...(input.viewId ? { view_id: input.viewId } : {}),
        ...(input.fieldNames?.length ? { field_names: input.fieldNames } : {}),
        ...(input.filter !== undefined ? { filter: input.filter } : {}),
        ...(input.sort?.length ? { sort: input.sort } : {}),
      }),
    },
  );

  return toRecordListResult(data);
}

export async function createFeishuBaseRecord(input: {
  clerkId: string;
  appToken: string;
  tableId: string;
  fields: Record<string, unknown>;
}) {
  const data = await feishuUserRequest<RecordResponse>(
    input.clerkId,
    `/bitable/v1/apps/${encodePathPart(input.appToken)}/tables/${encodePathPart(
      input.tableId,
    )}/records`,
    {
      method: "POST",
      body: JSON.stringify({ fields: input.fields }),
    },
  );

  return {
    created: true,
    record: toRecordResult(data.record),
  };
}

export async function updateFeishuBaseRecord(input: {
  clerkId: string;
  appToken: string;
  tableId: string;
  recordId: string;
  fields: Record<string, unknown>;
}) {
  const data = await feishuUserRequest<RecordResponse>(
    input.clerkId,
    `/bitable/v1/apps/${encodePathPart(input.appToken)}/tables/${encodePathPart(
      input.tableId,
    )}/records/${encodePathPart(input.recordId)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ fields: input.fields }),
    },
  );

  return {
    updated: true,
    record: toRecordResult(data.record),
  };
}

function toRecordListResult(data: RecordListResponse) {
  return {
    hasMore: data.has_more ?? false,
    nextPageToken: data.page_token ?? null,
    total: data.total ?? null,
    records: (data.items ?? []).map(toRecordResult),
  };
}

function toRecordResult(record: FeishuBaseRecord | undefined) {
  return {
    recordId: record?.record_id ?? "",
    fields: record?.fields ?? {},
    createdBy: record?.created_by ?? null,
    createdTime: record?.created_time ?? null,
    lastModifiedBy: record?.last_modified_by ?? null,
    lastModifiedTime: record?.last_modified_time ?? null,
  };
}
