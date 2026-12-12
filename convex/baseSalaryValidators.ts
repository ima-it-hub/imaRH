import { v } from "convex/values";

export const baseSalaryProfileValidator = v.object({
  arabicName: v.string(),
  frenchName: v.string(),
  employeeCode: v.string(),
  salaryEligible: v.boolean(),
  gender: v.string(),
  birthDate: v.string(),
  birthplace: v.string(),
  birthplaceCommune: v.optional(v.string()),
  childCount: v.number(),
  address: v.string(),
  bloodType: v.string(),
  previousDeclaration: v.string(),
  socialSecurityNumber: v.string(),
  educationLevel: v.string(),
  specialty: v.string(),
  status: v.string(),
  branch: v.string(),
  assignment: v.string(),
  position: v.string(),
  selections: v.record(v.string(), v.string()),
});

export const baseSalarySettingsValidator = v.object({
  parameters: v.object({
    seniorityCapYears: v.number(),
    seniorityRate: v.number(),
    seniorityAsOfDate: v.string(),
  }),
  grades: v.array(
    v.object({
      grade: v.number(),
      salary: v.number(),
    })
  ),
  positions: v.array(
    v.object({
      title: v.string(),
      assignment: v.string(),
      grade: v.number(),
      marketMinimum: v.number(),
      marketMaximum: v.number(),
    })
  ),
  jobOptions: v.array(
    v.object({
      title: v.string(),
      assignment: v.string(),
    })
  ),
  marketRows: v.array(
    v.object({
      title: v.string(),
      department: v.string(),
      grade: v.number(),
      minimum: v.number(),
      maximum: v.number(),
    })
  ),
  allowances: v.array(
    v.object({
      key: v.string(),
      label: v.string(),
      options: v.array(
        v.object({
          label: v.string(),
          amount: v.number(),
        })
      ),
    })
  ),
  lists: v.object({
    assignment: v.array(v.string()),
    bloodTypes: v.array(v.string()),
    educationLevels: v.array(v.string()),
    status: v.array(v.string()),
  }),
});
