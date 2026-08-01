import rawLegacySchema from "../../../docs/archive/schema-v1-draft/tripspec.schema.json";
import rawSchema from "../../../schema/tripspec.schema.v1.1.0.json";

const strictCompatibleLegacySchema = structuredClone(rawLegacySchema) as typeof rawLegacySchema & {
  $defs: {
    timeSpec: {
      allOf: Array<{
        then: { required: string[]; properties?: Record<string, true> };
      }>;
    };
  };
};

// The frozen 1.0 schema predates Ajv's strictRequired check. Declaring each
// conditionally-required property in its branch is validation-equivalent and
// lets the historical contract compile without weakening strict mode.
for (const branch of strictCompatibleLegacySchema.$defs.timeSpec.allOf) {
  branch.then.properties = Object.fromEntries(
    branch.then.required.map((property) => [property, true] as const)
  );
}

export const tripSpecV1_0Schema = strictCompatibleLegacySchema;
export const tripSpecSchema = rawSchema;
