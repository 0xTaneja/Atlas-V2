import { z } from "zod";
const value = z.string().nullable();
const target = z
  .object({
    toEntityId: z.string(),
    toSpaceId: value,
    position: value,
    toEntityName: value.optional(),
  })
  .nullable();
export const proposalContentSchema = z.object({
  proposalId: z.string(),
  spaceId: z.string(),
  proposalStatus: z.string(),
  entities: z
    .array(
      z.object({
        entityId: z.string(),
        name: value,
        values: z.array(
          z.object({
            propertyId: z.string(),
            propertyName: value.optional(),
            spaceId: z.string(),
            type: z.string(),
            before: value,
            after: value,
          }),
        ),
        relations: z.array(
          z.object({
            relationId: z.string(),
            typeId: z.string(),
            typeName: value.optional(),
            spaceId: z.string(),
            changeType: z.enum(["ADD", "REMOVE", "UPDATE"]),
            before: target,
            after: target,
          }),
        ),
        blocks: z.array(
          z.object({
            id: z.string(),
            type: z.string(),
            before: value,
            after: value,
          }),
        ),
      }),
    )
    .max(50),
  pagination: z.object({
    cursor: value,
    hasMore: z.boolean(),
    totalEntities: z.number().int().nonnegative(),
  }),
});
export type ProposalContent = z.infer<typeof proposalContentSchema> & {
  fetchedAt: string;
  version: number;
  status: string;
};
