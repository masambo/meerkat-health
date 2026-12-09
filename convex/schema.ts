import { defineSchema, defineTable } from "convex/server";
import { paymentMethod } from "./lib/money";
import { v } from "convex/values";
import { diagnosisGroup, practiceKind } from "./lib/kind";
import { recordContent } from "./lib/records";

const role = v.union(
  v.literal("platform_admin"),
  v.literal("practice_admin"),
  v.literal("doctor"),
  v.literal("secretary"),
);

const claimStatus = v.union(
  v.literal("draft"),
  v.literal("validated"),
  v.literal("ready"),
  v.literal("submitted"),
  v.literal("paid"),
  v.literal("part_paid"),
  v.literal("rejected"),
  v.literal("resubmitted"),
  v.literal("written_off"),
);

export default defineSchema({
  users: defineTable({
    practiceId: v.optional(v.id("practices")),
    doctorId: v.optional(v.id("doctors")),
    name: v.string(),
    email: v.string(),
    role,
    passwordHash: v.string(),
    totpSecret: v.optional(v.string()),
    totpEnabled: v.boolean(),
    backupCodeHashes: v.array(v.string()),
    demoHint: v.boolean(),
    active: v.boolean(),
    failedAttempts: v.number(),
    lockedUntil: v.optional(v.number()),
  })
    .index("by_email", ["email"])
    .index("by_practice", ["practiceId"]),

  sessions: defineTable({
    userId: v.id("users"),
    token: v.string(),
    expiresAt: v.number(),
  }).index("by_token", ["token"]),

  challenges: defineTable({
    userId: v.id("users"),
    token: v.string(),
    purpose: v.union(v.literal("login"), v.literal("enroll")),
    expiresAt: v.number(),
  }).index("by_token", ["token"]),

  practices: defineTable({
    name: v.string(),
    practiceNumber: v.string(),
    address: v.string(),
    city: v.string(),
    phone: v.string(),
    email: v.string(),
    plan: v.string(),
    acceptedFunds: v.array(v.string()),
    kind: v.optional(practiceKind),
    vatRegistered: v.optional(v.boolean()),
    vatNumber: v.optional(v.string()),
    vatRate: v.optional(v.number()),
    bankDetails: v.optional(v.string()),
    discipline: v.optional(v.string()),
    tools: v.optional(v.array(v.string())),
    stockCategories: v.optional(v.array(v.string())),
    lockedUntil: v.optional(v.string()),
    taxRate: v.optional(v.number()),
    yearEndMonth: v.optional(v.number()),
    logoId: v.optional(v.id("_storage")),
    brand: v.optional(
      v.object({
        palette: v.string(),
        primary: v.string(),
        sidebar: v.string(),
        sidebarStyle: v.union(v.literal("dark"), v.literal("light"), v.literal("brand")),
        corners: v.union(v.literal("soft"), v.literal("round"), v.literal("square")),
      }),
    ),
    documents: v.optional(
      v.object({
        template: v.string(),
        accent: v.string(),
        font: v.union(v.literal("sans"), v.literal("serif")),
        logoSize: v.union(v.literal("small"), v.literal("medium"), v.literal("large")),
        showLogo: v.boolean(),
        footer: v.string(),
        invoiceNote: v.string(),
        quoteNote: v.string(),
        quoteValidDays: v.number(),
        statementNote: v.string(),
        receiptNote: v.string(),
        bankOnInvoice: v.boolean(),
        bankOnStatement: v.boolean(),
        bankOnQuote: v.boolean(),
        signature: v.boolean(),
      }),
    ),
  }).index("by_practiceNumber", ["practiceNumber"]),

  customFields: defineTable({
    practiceId: v.id("practices"),
    entity: v.union(v.literal("patient"), v.literal("visit"), v.literal("stock_item")),
    key: v.string(),
    label: v.string(),
    type: v.union(
      v.literal("text"),
      v.literal("textarea"),
      v.literal("number"),
      v.literal("date"),
      v.literal("select"),
      v.literal("checkbox"),
    ),
    options: v.array(v.string()),
    required: v.boolean(),
    active: v.boolean(),
    order: v.number(),
  }).index("by_practice", ["practiceId"]),

  clinicalTemplates: defineTable({
    practiceId: v.id("practices"),
    name: v.string(),
    fields: v.array(
      v.object({
        key: v.string(),
        label: v.string(),
        type: v.union(v.literal("text"), v.literal("textarea"), v.literal("number"), v.literal("date"), v.literal("select"), v.literal("checkbox")),
        options: v.array(v.string()),
        required: v.boolean(),
        unit: v.optional(v.string()),
      }),
    ),
    printable: v.boolean(),
    active: v.boolean(),
  }).index("by_practice", ["practiceId"]),

  accounts: defineTable({
    practiceId: v.id("practices"),
    code: v.string(),
    name: v.string(),
    type: v.union(v.literal("asset"), v.literal("liability"), v.literal("equity"), v.literal("income"), v.literal("expense")),
    category: v.boolean(),
    active: v.boolean(),
  }).index("by_practice", ["practiceId"]),

  journals: defineTable({
    practiceId: v.id("practices"),
    number: v.string(),
    date: v.string(),
    memo: v.string(),
    lines: v.array(v.object({ account: v.string(), debit: v.number(), credit: v.number(), description: v.optional(v.string()) })),
    source: v.optional(v.string()),
    reversalOf: v.optional(v.id("journals")),
    reversedBy: v.optional(v.id("journals")),
    userId: v.id("users"),
    time: v.number(),
  }).index("by_practice", ["practiceId"]),

  assets: defineTable({
    practiceId: v.id("practices"),
    name: v.string(),
    acquired: v.string(),
    cost: v.number(),
    residual: v.number(),
    lifeMonths: v.number(),
    paidFrom: v.string(),
    reference: v.optional(v.string()),
    disposed: v.optional(v.string()),
    proceeds: v.optional(v.number()),
    userId: v.id("users"),
  }).index("by_practice", ["practiceId"]),

  bankLines: defineTable({
    practiceId: v.id("practices"),
    batch: v.string(),
    date: v.string(),
    description: v.string(),
    amount: v.number(),
    fingerprint: v.string(),
    match: v.optional(v.string()),
    journalId: v.optional(v.id("journals")),
    importedAt: v.number(),
  })
    .index("by_practice", ["practiceId"])
    .index("by_practice_fingerprint", ["practiceId", "fingerprint"]),

  doctors: defineTable({
    practiceId: v.id("practices"),
    name: v.string(),
    qualification: v.string(),
    providerNumber: v.string(),
    active: v.boolean(),
    // Diary hours as "HH:MM". Missing means the practice default (08:00–17:00).
    workStart: v.optional(v.string()),
    workEnd: v.optional(v.string()),
    workDays: v.optional(v.array(v.number())),
  }).index("by_practice", ["practiceId"]),

  appointments: defineTable({
    practiceId: v.id("practices"),
    patientId: v.id("patients"),
    doctorId: v.id("doctors"),
    date: v.string(),
    start: v.string(),
    minutes: v.number(),
    reason: v.optional(v.string()),
    status: v.union(
      v.literal("booked"),
      v.literal("arrived"),
      v.literal("completed"),
      v.literal("cancelled"),
      v.literal("no_show"),
    ),
    dailyEntryId: v.optional(v.id("dailyEntries")),
    reminderQueued: v.optional(v.boolean()),
    createdBy: v.id("users"),
  })
    .index("by_practice_date", ["practiceId", "date"])
    .index("by_patient", ["patientId"])
    .index("by_date", ["date"]),

  remittances: defineTable({
    practiceId: v.id("practices"),
    reference: v.string(),
    fund: v.optional(v.string()),
    date: v.string(),
    fingerprint: v.string(),
    controlTotal: v.optional(v.number()),
    lineTotal: v.number(),
    lineCount: v.number(),
    matchedCount: v.number(),
    exceptionCount: v.number(),
    importedAt: v.number(),
    userId: v.id("users"),
  })
    .index("by_practice", ["practiceId"])
    .index("by_practice_fingerprint", ["practiceId", "fingerprint"])
    .index("by_practice_reference", ["practiceId", "reference"]),

  remittanceLines: defineTable({
    practiceId: v.id("practices"),
    remittanceId: v.id("remittances"),
    row: v.number(),
    claimReference: v.optional(v.string()),
    memberNumber: v.optional(v.string()),
    serviceDate: v.optional(v.string()),
    amount: v.number(),
    adjustment: v.optional(v.string()),
    claimId: v.optional(v.id("claims")),
    paymentId: v.optional(v.id("payments")),
    status: v.union(
      v.literal("matched"),
      v.literal("exception"),
      v.literal("resolved"),
      v.literal("duplicate"),
    ),
    matchedBy: v.optional(v.string()),
    reason: v.optional(v.string()),
  })
    .index("by_remittance", ["remittanceId"])
    .index("by_practice_status", ["practiceId", "status"]),

  clinicalRecords: defineTable({
    practiceId: v.id("practices"),
    patientId: v.id("patients"),
    visitId: v.optional(v.id("visits")),
    doctorId: v.optional(v.id("doctors")),
    authorId: v.id("users"),
    content: recordContent,
    type: v.string(),
    time: v.number(),
    replaces: v.optional(v.id("clinicalRecords")),
    supersededBy: v.optional(v.id("clinicalRecords")),
  })
    .index("by_patient", ["patientId"])
    .index("by_visit", ["visitId"])
    .index("by_practice_type", ["practiceId", "type"]),

  codeReleases: defineTable({
    type: v.union(v.literal("tariff"), v.literal("icd10"), v.literal("medicine")),
    source: v.string(),
    version: v.string(),
    effectiveFrom: v.string(),
    added: v.number(),
    updated: v.number(),
    importedAt: v.number(),
    userId: v.id("users"),
  }).index("by_type", ["type"]),

  patients: defineTable({
    practiceId: v.id("practices"),
    firstName: v.string(),
    lastName: v.string(),
    idNumber: v.string(),
    dateOfBirth: v.string(),
    gender: v.string(),
    phone: v.string(),
    email: v.optional(v.string()),
    address: v.optional(v.string()),
    cashPatient: v.boolean(),
    smsOptOut: v.boolean(),
    idStorageId: v.optional(v.id("_storage")),
    custom: v.optional(v.record(v.string(), v.string())),
  })
    .index("by_practice", ["practiceId"])
    .index("by_practice_idNumber", ["practiceId", "idNumber"]),

  coverages: defineTable({
    practiceId: v.id("practices"),
    patientId: v.id("patients"),
    fund: v.string(),
    administrator: v.string(),
    memberNumber: v.string(),
    dependantCode: v.string(),
    mainMemberName: v.string(),
    active: v.boolean(),
    cardStorageId: v.optional(v.id("_storage")),
  })
    .index("by_patient", ["patientId"])
    .index("by_practice", ["practiceId"]),

  consents: defineTable({
    practiceId: v.id("practices"),
    patientId: v.id("patients"),
    type: v.string(),
    granted: v.boolean(),
    date: v.string(),
    note: v.optional(v.string()),
    userId: v.id("users"),
  }).index("by_patient", ["patientId"]),

  dailyEntries: defineTable({
    practiceId: v.id("practices"),
    patientId: v.id("patients"),
    doctorId: v.optional(v.id("doctors")),
    date: v.string(),
    status: v.union(
      v.literal("expected"),
      v.literal("arrived"),
      v.literal("in_consult"),
      v.literal("done"),
    ),
    note: v.optional(v.string()),
    visitId: v.optional(v.id("visits")),
  }).index("by_practice_date", ["practiceId", "date"]),

  visits: defineTable({
    practiceId: v.id("practices"),
    patientId: v.id("patients"),
    doctorId: v.id("doctors"),
    coverageId: v.optional(v.id("coverages")),
    date: v.string(),
    billing: v.union(v.literal("medical_aid"), v.literal("cash")),
    status: v.union(v.literal("open"), v.literal("billed"), v.literal("closed")),
    notes: v.optional(v.string()),
    custom: v.optional(v.record(v.string(), v.string())),
  })
    .index("by_practice_date", ["practiceId", "date"])
    .index("by_patient", ["patientId"]),

  visitItems: defineTable({
    practiceId: v.id("practices"),
    visitId: v.id("visits"),
    tariffCode: v.string(),
    description: v.string(),
    icd10: v.string(),
    secondaryIcd10: v.optional(v.array(v.string())),
    icdDescription: v.string(),
    quantity: v.number(),
    amount: v.number(),
    stockItemId: v.optional(v.id("stockItems")),
    vat: v.optional(v.number()),
  }).index("by_visit", ["visitId"]),

  claims: defineTable({
    practiceId: v.id("practices"),
    visitId: v.id("visits"),
    coverageId: v.optional(v.id("coverages")),
    patientId: v.id("patients"),
    reference: v.string(),
    status: claimStatus,
    total: v.number(),
    channel: v.optional(v.string()),
    externalReference: v.optional(v.string()),
    submittedAt: v.optional(v.number()),
    resubmissionCount: v.number(),
  })
    .index("by_practice", ["practiceId"])
    .index("by_practice_status", ["practiceId", "status"])
    .index("by_visit", ["visitId"])
    .index("by_practice_reference", ["practiceId", "reference"]),

  claimEvents: defineTable({
    practiceId: v.id("practices"),
    claimId: v.id("claims"),
    status: v.string(),
    note: v.string(),
    submissionChannel: v.optional(v.string()),
    externalReference: v.optional(v.string()),
    snapshotId: v.optional(v.id("claimSubmissionSnapshots")),
    time: v.number(),
    userId: v.id("users"),
  })
    .index("by_claim", ["claimId"])
    .index("by_practice", ["practiceId"]),

  claimSubmissionSnapshots: defineTable({
    practiceId: v.id("practices"),
    claimId: v.id("claims"),
    payload: v.string(),
  }).index("by_claim", ["claimId"]),

  claimChecks: defineTable({
    practiceId: v.id("practices"),
    claimId: v.id("claims"),
    ruleCode: v.string(),
    severity: v.union(v.literal("error"), v.literal("warning")),
    message: v.string(),
  }).index("by_claim", ["claimId"]),

  payments: defineTable({
    practiceId: v.id("practices"),
    claimId: v.optional(v.id("claims")),
    patientId: v.id("patients"),
    invoiceId: v.optional(v.id("invoices")),
    amount: v.number(),
    date: v.string(),
    source: v.union(
      v.literal("medical_aid"),
      v.literal("patient"),
      v.literal("payrun"),
    ),
    payrunReference: v.optional(v.string()),
    note: v.optional(v.string()),
    method: v.optional(paymentMethod),
    receiptNumber: v.optional(v.string()),
    reference: v.optional(v.string()),
    cashUpId: v.optional(v.id("cashUps")),
    receivedBy: v.optional(v.id("users")),
  })
    .index("by_practice", ["practiceId"])
    .index("by_practice_date", ["practiceId", "date"])
    .index("by_claim", ["claimId"])
    .index("by_patient", ["patientId"]),

  rejections: defineTable({
    practiceId: v.id("practices"),
    claimId: v.id("claims"),
    reason: v.string(),
    administratorMessage: v.string(),
    fixedAt: v.optional(v.number()),
  })
    .index("by_claim", ["claimId"])
    .index("by_practice", ["practiceId"]),

  codes: defineTable({
    type: v.union(v.literal("tariff"), v.literal("icd10"), v.literal("medicine")),
    code: v.string(),
    description: v.string(),
    validFrom: v.string(),
    qualification: v.optional(v.string()),
    group: v.optional(diagnosisGroup),
    benchmarkCents: v.optional(v.number()),
    active: v.boolean(),
    releaseId: v.optional(v.id("codeReleases")),
  })
    .index("by_type_code", ["type", "code"])
    .index("by_type", ["type"]),

  rules: defineTable({
    code: v.string(),
    name: v.string(),
    version: v.number(),
    severity: v.union(v.literal("error"), v.literal("warning")),
    message: v.string(),
    active: v.boolean(),
  }).index("by_code", ["code"]),

  priceLists: defineTable({
    practiceId: v.id("practices"),
    tariffCode: v.string(),
    price: v.number(),
  })
    .index("by_practice", ["practiceId"])
    .index("by_practice_code", ["practiceId", "tariffCode"]),

  labJobs: defineTable({
    practiceId: v.id("practices"),
    patientId: v.id("patients"),
    work: v.string(),
    laboratory: v.string(),
    sentDate: v.string(),
    dueDate: v.string(),
    status: v.union(v.literal("at_lab"), v.literal("ready_to_fit"), v.literal("fitted")),
  }).index("by_practice", ["practiceId"]),

  imagingStudies: defineTable({
    practiceId: v.id("practices"),
    patientId: v.id("patients"),
    study: v.string(),
    modality: v.union(v.literal("xray"), v.literal("ultrasound"), v.literal("ct")),
    requestedDate: v.string(),
    status: v.union(v.literal("booked"), v.literal("imaged"), v.literal("reported")),
  }).index("by_practice", ["practiceId"]),

  specimens: defineTable({
    practiceId: v.id("practices"),
    patientId: v.id("patients"),
    test: v.string(),
    sample: v.union(v.literal("blood"), v.literal("urine"), v.literal("swab")),
    receivedDate: v.string(),
    status: v.union(v.literal("received"), v.literal("in_process"), v.literal("result_ready")),
  }).index("by_practice", ["practiceId"]),

  // Hospital: wards hold beds; an admission puts a patient in a bed until discharge.
  wards: defineTable({
    practiceId: v.id("practices"),
    name: v.string(),
  }).index("by_practice", ["practiceId"]),

  beds: defineTable({
    practiceId: v.id("practices"),
    wardId: v.id("wards"),
    label: v.string(),
    status: v.union(v.literal("free"), v.literal("occupied"), v.literal("cleaning"), v.literal("closed")),
  })
    .index("by_practice", ["practiceId"])
    .index("by_ward", ["wardId"]),

  admissions: defineTable({
    practiceId: v.id("practices"),
    patientId: v.id("patients"),
    bedId: v.id("beds"),
    reason: v.string(),
    doctorName: v.optional(v.string()),
    admittedDate: v.string(),
    status: v.union(v.literal("admitted"), v.literal("discharged")),
    dischargedDate: v.optional(v.string()),
    dischargeNote: v.optional(v.string()),
  })
    .index("by_practice_status", ["practiceId", "status"])
    .index("by_bed_status", ["bedId", "status"]),

  // Hospital staff roster: a day shift runs 07:00–19:00, a night shift 19:00–07:00 the next morning.
  shifts: defineTable({
    practiceId: v.id("practices"),
    date: v.string(),
    period: v.union(v.literal("day"), v.literal("night")),
    wardId: v.optional(v.id("wards")),
    staffName: v.string(),
    staffRole: v.string(),
  }).index("by_practice_date", ["practiceId", "date"]),

  courses: defineTable({
    practiceId: v.id("practices"),
    patientId: v.id("patients"),
    condition: v.string(),
    sessionsPlanned: v.number(),
    sessionsDone: v.number(),
    status: v.union(v.literal("active"), v.literal("complete")),
  }).index("by_practice", ["practiceId"]),

  referrals: defineTable({
    practiceId: v.id("practices"),
    patientId: v.id("patients"),
    reason: v.string(),
    fromPractice: v.string(),
    receivedDate: v.string(),
    status: v.union(v.literal("waiting"), v.literal("seen"), v.literal("letter_sent")),
  }).index("by_practice", ["practiceId"]),

  opticalOrders: defineTable({
    practiceId: v.id("practices"),
    patientId: v.id("patients"),
    item: v.union(v.literal("spectacles"), v.literal("contacts")),
    description: v.string(),
    supplier: v.string(),
    orderedDate: v.string(),
    status: v.union(v.literal("on_order"), v.literal("ready_to_collect"), v.literal("collected")),
  }).index("by_practice", ["practiceId"]),

  stockBatches: defineTable({
    practiceId: v.id("practices"),
    code: v.string(),
    description: v.string(),
    batchNumber: v.string(),
    expiry: v.string(),
    quantity: v.number(),
    unitPrice: v.number(),
    itemId: v.optional(v.id("stockItems")),
    unitCost: v.optional(v.number()),
  })
    .index("by_practice", ["practiceId"])
    .index("by_item", ["itemId"]),

  stockItems: defineTable({
    practiceId: v.id("practices"),
    name: v.string(),
    code: v.optional(v.string()),
    category: v.string(),
    unit: v.string(),
    reorderLevel: v.number(),
    reorderQuantity: v.number(),
    sellPrice: v.number(),
    lastCost: v.optional(v.number()),
    vatable: v.boolean(),
    tracksExpiry: v.boolean(),
    supplierId: v.optional(v.id("suppliers")),
    active: v.boolean(),
    custom: v.optional(v.record(v.string(), v.string())),
  }).index("by_practice", ["practiceId"]),

  stockMoves: defineTable({
    practiceId: v.id("practices"),
    itemId: v.id("stockItems"),
    batchId: v.optional(v.id("stockBatches")),
    kind: v.union(
      v.literal("receive"),
      v.literal("sale"),
      v.literal("dispense"),
      v.literal("use"),
      v.literal("write_off"),
      v.literal("count"),
      v.literal("return"),
      v.literal("restock"),
    ),
    quantity: v.number(),
    unitCost: v.number(),
    date: v.string(),
    reference: v.optional(v.string()),
    note: v.optional(v.string()),
    userId: v.id("users"),
    time: v.number(),
  })
    .index("by_practice", ["practiceId"])
    .index("by_item", ["itemId"]),

  suppliers: defineTable({
    practiceId: v.id("practices"),
    name: v.string(),
    contact: v.optional(v.string()),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    vatNumber: v.optional(v.string()),
    accountNumber: v.optional(v.string()),
    paymentTermsDays: v.number(),
    active: v.boolean(),
  }).index("by_practice", ["practiceId"]),

  purchaseOrders: defineTable({
    practiceId: v.id("practices"),
    supplierId: v.id("suppliers"),
    number: v.string(),
    status: v.union(
      v.literal("draft"),
      v.literal("ordered"),
      v.literal("part_received"),
      v.literal("received"),
      v.literal("cancelled"),
    ),
    lines: v.array(
      v.object({
        itemId: v.id("stockItems"),
        quantity: v.number(),
        unitCost: v.number(),
        received: v.number(),
      }),
    ),
    orderedOn: v.optional(v.string()),
    expectedOn: v.optional(v.string()),
    note: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_practice", ["practiceId"]),

  expenses: defineTable({
    practiceId: v.id("practices"),
    supplierId: v.optional(v.id("suppliers")),
    payee: v.string(),
    category: v.string(),
    date: v.string(),
    dueDate: v.optional(v.string()),
    reference: v.optional(v.string()),
    amount: v.number(),
    vat: v.number(),
    status: v.union(v.literal("unpaid"), v.literal("paid"), v.literal("void")),
    paidOn: v.optional(v.string()),
    method: v.optional(paymentMethod),
    purchaseOrderId: v.optional(v.id("purchaseOrders")),
    stock: v.optional(v.boolean()),
    cashUpId: v.optional(v.id("cashUps")),
    note: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_practice", ["practiceId"]),

  cashUps: defineTable({
    practiceId: v.id("practices"),
    date: v.string(),
    expected: v.object({ cash: v.number(), card: v.number(), eft: v.number(), mobile: v.number(), cheque: v.number() }),
    pettyCash: v.number(),
    countedCash: v.number(),
    variance: v.number(),
    banked: v.number(),
    note: v.optional(v.string()),
    userId: v.id("users"),
    time: v.number(),
  }).index("by_practice", ["practiceId"]),

  invoices: defineTable({
    practiceId: v.id("practices"),
    patientId: v.id("patients"),
    claimId: v.optional(v.id("claims")),
    visitId: v.optional(v.id("visits")),
    number: v.string(),
    kind: v.union(v.literal("cash"), v.literal("copay"), v.literal("sale")),
    amount: v.number(),
    vat: v.optional(v.number()),
    lines: v.optional(
      v.array(
        v.object({
          description: v.string(),
          code: v.optional(v.string()),
          itemId: v.optional(v.id("stockItems")),
          quantity: v.number(),
          unitPrice: v.number(),
          vat: v.number(),
        }),
      ),
    ),
    status: v.union(v.literal("issued"), v.literal("paid"), v.literal("void")),
    issuedAt: v.number(),
    dueDate: v.string(),
  })
    .index("by_practice", ["practiceId"])
    .index("by_patient", ["patientId"]),

  /** Estimates given to patients before treatment. Accepted quotes become cash invoices. */
  quotes: defineTable({
    practiceId: v.id("practices"),
    patientId: v.id("patients"),
    doctorId: v.optional(v.id("doctors")),
    number: v.string(),
    date: v.string(),
    validUntil: v.string(),
    lines: v.array(
      v.object({
        description: v.string(),
        code: v.optional(v.string()),
        tooth: v.optional(v.number()),
        quantity: v.number(),
        unitPrice: v.number(),
        vatable: v.optional(v.boolean()),
      }),
    ),
    note: v.optional(v.string()),
    status: v.union(
      v.literal("draft"),
      v.literal("sent"),
      v.literal("accepted"),
      v.literal("declined"),
      v.literal("invoiced"),
    ),
    invoiceId: v.optional(v.id("invoices")),
    /** The treatment plan on a visit this quote was copied from. */
    recordId: v.optional(v.id("clinicalRecords")),
    createdBy: v.id("users"),
    createdAt: v.number(),
  })
    .index("by_practice", ["practiceId"])
    .index("by_patient", ["patientId"]),

  messages: defineTable({
    practiceId: v.id("practices"),
    patientId: v.id("patients"),
    invoiceId: v.optional(v.id("invoices")),
    text: v.string(),
    status: v.union(v.literal("queued"), v.literal("sent"), v.literal("failed")),
    time: v.number(),
    channel: v.literal("sms"),
  })
    .index("by_practice", ["practiceId"])
    .index("by_patient", ["patientId"]),

  auditLog: defineTable({
    practiceId: v.optional(v.id("practices")),
    userId: v.id("users"),
    action: v.string(),
    record: v.string(),
    time: v.number(),
  }).index("by_practice", ["practiceId"]),

  counters: defineTable({
    practiceId: v.id("practices"),
    name: v.string(),
    next: v.number(),
  }).index("by_practice_name", ["practiceId", "name"]),
});
