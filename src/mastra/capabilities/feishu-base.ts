import { createTool } from "@mastra/core/tools";
import type { RequestContext } from "@mastra/core/request-context";
import { z } from "zod";

import {
  createFeishuBaseRecord,
  listFeishuBaseFields,
  listFeishuBaseRecords,
  listFeishuBaseTables,
  searchFeishuBaseRecords,
  searchFeishuBases,
  updateFeishuBaseRecord,
} from "@/server/feishu/base-client";

type CapabilityRequestContext = {
  clerkId: string;
};

function getClerkId(context: {
  requestContext?: RequestContext<CapabilityRequestContext>;
}) {
  const clerkId = context.requestContext?.get("clerkId");
  if (typeof clerkId !== "string" || !clerkId) {
    throw new Error("Agent request context missing clerkId");
  }

  return clerkId;
}

const paginationSchema = {
  pageSize: z
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .describe("返回条数，默认 20，最大 100。"),
  pageToken: z
    .string()
    .optional()
    .describe("继续翻页时传上一次结果里的 nextPageToken，首次调用不要传。"),
};

const baseLocationSchema = {
  appToken: z.string().min(1).describe("多维表格 app_token，通常来自搜索结果或 Base 链接"),
};

const tableLocationSchema = {
  ...baseLocationSchema,
  tableId: z.string().min(1).describe("数据表 table_id"),
};

const fieldsSchema = z
  .record(z.string(), z.unknown())
  .describe("要写入的字段值对象，key 使用真实字段名或 field_id；不要写公式、lookup、创建时间等只读字段。");

export function createFeishuBaseTools() {
  return {
    searchFeishuBases: createTool<
      "searchFeishuBases",
      z.ZodObject<{
        query: z.ZodString;
        pageSize: z.ZodOptional<z.ZodNumber>;
        pageToken: z.ZodOptional<z.ZodString>;
      }>,
      undefined,
      undefined,
      undefined,
      CapabilityRequestContext
    >({
      id: "searchFeishuBases",
      description:
        "搜索当前用户有权限访问的飞书多维表格/Base。用于根据标题、关键词或用户意图找到 appToken。",
      inputSchema: z.object({
        query: z.string().min(1).describe("搜索关键词或多维表格标题线索"),
        ...paginationSchema,
      }),
      requestContextSchema: z.object({ clerkId: z.string().min(1) }),
      execute: async (input, context) =>
        searchFeishuBases({
          clerkId: getClerkId(context),
          query: input.query,
          pageSize: input.pageSize,
          pageToken: input.pageToken,
        }),
    }),
    listFeishuBaseTables: createTool<
      "listFeishuBaseTables",
      z.ZodObject<{
        appToken: z.ZodString;
        pageSize: z.ZodOptional<z.ZodNumber>;
        pageToken: z.ZodOptional<z.ZodString>;
      }>,
      undefined,
      undefined,
      undefined,
      CapabilityRequestContext
    >({
      id: "listFeishuBaseTables",
      description:
        "列出指定飞书多维表格里的数据表。拿到 appToken 后先调用它确认 tableId。",
      inputSchema: z.object({
        ...baseLocationSchema,
        ...paginationSchema,
      }),
      requestContextSchema: z.object({ clerkId: z.string().min(1) }),
      execute: async (input, context) =>
        listFeishuBaseTables({
          clerkId: getClerkId(context),
          appToken: input.appToken,
          pageSize: input.pageSize,
          pageToken: input.pageToken,
        }),
    }),
    listFeishuBaseFields: createTool<
      "listFeishuBaseFields",
      z.ZodObject<{
        appToken: z.ZodString;
        tableId: z.ZodString;
        pageSize: z.ZodOptional<z.ZodNumber>;
        pageToken: z.ZodOptional<z.ZodString>;
      }>,
      undefined,
      undefined,
      undefined,
      CapabilityRequestContext
    >({
      id: "listFeishuBaseFields",
      description:
        "列出指定数据表字段。读取或写入记录前先调用它确认真实字段名、field_id 和只读字段。",
      inputSchema: z.object({
        ...tableLocationSchema,
        ...paginationSchema,
      }),
      requestContextSchema: z.object({ clerkId: z.string().min(1) }),
      execute: async (input, context) =>
        listFeishuBaseFields({
          clerkId: getClerkId(context),
          appToken: input.appToken,
          tableId: input.tableId,
          pageSize: input.pageSize,
          pageToken: input.pageToken,
        }),
    }),
    listFeishuBaseRecords: createTool<
      "listFeishuBaseRecords",
      z.ZodObject<{
        appToken: z.ZodString;
        tableId: z.ZodString;
        viewId: z.ZodOptional<z.ZodString>;
        fieldNames: z.ZodOptional<z.ZodArray<z.ZodString>>;
        pageSize: z.ZodOptional<z.ZodNumber>;
        pageToken: z.ZodOptional<z.ZodString>;
      }>,
      undefined,
      undefined,
      undefined,
      CapabilityRequestContext
    >({
      id: "listFeishuBaseRecords",
      description:
        "分页读取多维表格记录。只代表当前页结果；若 hasMore 为 true，需要继续用 nextPageToken 翻页。",
      inputSchema: z.object({
        ...tableLocationSchema,
        viewId: z.string().optional().describe("可选视图 ID，用于读取某个视图下的记录"),
        fieldNames: z
          .array(z.string().min(1))
          .optional()
          .describe("可选字段名列表，用于裁剪返回字段，降低上下文长度。"),
        ...paginationSchema,
      }),
      requestContextSchema: z.object({ clerkId: z.string().min(1) }),
      execute: async (input, context) =>
        listFeishuBaseRecords({
          clerkId: getClerkId(context),
          appToken: input.appToken,
          tableId: input.tableId,
          viewId: input.viewId,
          fieldNames: input.fieldNames,
          pageSize: input.pageSize,
          pageToken: input.pageToken,
        }),
    }),
    searchFeishuBaseRecords: createTool<
      "searchFeishuBaseRecords",
      z.ZodObject<{
        appToken: z.ZodString;
        tableId: z.ZodString;
        viewId: z.ZodOptional<z.ZodString>;
        fieldNames: z.ZodOptional<z.ZodArray<z.ZodString>>;
        filter: z.ZodOptional<z.ZodUnknown>;
        sort: z.ZodOptional<z.ZodArray<z.ZodUnknown>>;
        pageSize: z.ZodOptional<z.ZodNumber>;
        pageToken: z.ZodOptional<z.ZodString>;
      }>,
      undefined,
      undefined,
      undefined,
      CapabilityRequestContext
    >({
      id: "searchFeishuBaseRecords",
      description:
        "按飞书多维表格 filter/sort 条件分页查询记录。用于结构化筛选、排序、Top N；不要先拉全表再本地过滤。",
      inputSchema: z.object({
        ...tableLocationSchema,
        viewId: z.string().optional().describe("可选视图 ID"),
        fieldNames: z
          .array(z.string().min(1))
          .optional()
          .describe("可选字段名列表，用于裁剪返回字段。"),
        filter: z
          .unknown()
          .optional()
          .describe("飞书 records/search 的 filter 对象，字段名必须来自 listFeishuBaseFields。"),
        sort: z
          .array(z.unknown())
          .optional()
          .describe("飞书 records/search 的 sort 数组，字段名必须来自 listFeishuBaseFields。"),
        ...paginationSchema,
      }),
      requestContextSchema: z.object({ clerkId: z.string().min(1) }),
      execute: async (input, context) =>
        searchFeishuBaseRecords({
          clerkId: getClerkId(context),
          appToken: input.appToken,
          tableId: input.tableId,
          viewId: input.viewId,
          fieldNames: input.fieldNames,
          filter: input.filter,
          sort: input.sort,
          pageSize: input.pageSize,
          pageToken: input.pageToken,
        }),
    }),
    createFeishuBaseRecord: createTool<
      "createFeishuBaseRecord",
      z.ZodObject<{
        appToken: z.ZodString;
        tableId: z.ZodString;
        fields: z.ZodRecord<z.ZodString, z.ZodUnknown>;
      }>,
      undefined,
      undefined,
      undefined,
      CapabilityRequestContext
    >({
      id: "createFeishuBaseRecord",
      description:
        "在飞书多维表格中创建一条记录。仅在用户明确要求新增记录时使用；写入前先读取字段结构。",
      inputSchema: z.object({
        ...tableLocationSchema,
        fields: fieldsSchema,
      }),
      requestContextSchema: z.object({ clerkId: z.string().min(1) }),
      execute: async (input, context) =>
        createFeishuBaseRecord({
          clerkId: getClerkId(context),
          appToken: input.appToken,
          tableId: input.tableId,
          fields: input.fields,
        }),
    }),
    updateFeishuBaseRecord: createTool<
      "updateFeishuBaseRecord",
      z.ZodObject<{
        appToken: z.ZodString;
        tableId: z.ZodString;
        recordId: z.ZodString;
        fields: z.ZodRecord<z.ZodString, z.ZodUnknown>;
      }>,
      undefined,
      undefined,
      undefined,
      CapabilityRequestContext
    >({
      id: "updateFeishuBaseRecord",
      description:
        "更新飞书多维表格中的一条已有记录。仅在用户明确指定要修改的记录和字段时使用；不会删除记录。",
      inputSchema: z.object({
        ...tableLocationSchema,
        recordId: z.string().min(1).describe("要更新的记录 record_id"),
        fields: fieldsSchema,
      }),
      requestContextSchema: z.object({ clerkId: z.string().min(1) }),
      execute: async (input, context) =>
        updateFeishuBaseRecord({
          clerkId: getClerkId(context),
          appToken: input.appToken,
          tableId: input.tableId,
          recordId: input.recordId,
          fields: input.fields,
        }),
    }),
  };
}
