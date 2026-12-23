export interface NewsletterHubStrings {
  tabs: { overview: string; editorial: string; schedule: string; automations: string; audience: string; 'test-center': string }
  kpi: { totalSubscribers: string; editionsSent: string; avgOpenRate: string; avgClickRate: string; bounceRate: string }
  actions: { newEdition: string; newIdea: string; newDraft: string; scheduleNext: string; viewSubscribers: string; fullAnalytics: string; exportCsv: string; configure: string; retry: string }
  empty: { noData: string; noEditions: string; noSubscribers: string; noActivity: string; startPipeline: string; addIdea: string; configCadence: string }
  status: { active: string; atRisk: string; bounced: string; unsubscribed: string; anonymized: string; paused: string }
  overview: { healthScore: string; engagementFunnel: string; deliverability: string; topEditions: string; recentActivity: string; publicationPerformance: string; subscriberGrowth: string; sent: string; delivered: string; opened: string; clicked: string; verified: string; failed: string; complaintRate: string; threshold: string; opens: string; clicks: string; type: string; subs: string; sentCount: string; openPct: string; clickPct: string; trend: string }
  editorial: { throughput: string; avgTime: string; movedForward: string; bottleneck: string; searchEditions: string; idea: string; draft: string; ready: string; review: string; scheduled: string; sending: string; sent: string; issues: string; archive: string; none: string; chars: string; images: string; noType: string; changeType: string; reassigned: string; untitled: string; open: string; moveTo: string; duplicate: string; delete: string; deleted: string; deleteFailed: string; confirmDelete: string; quickAddPlaceholder: string; ideaCreated: string; ideaFailed: string }
  schedule: { fillRate: string; next7Days: string; missed: string; failed: string; activeTypes: string; emptySlot: string; assignEdition: string; cadenceConfig: string; sendWindow: string; startDay: string; subs: string; openRate: string; resumeCadence: string; pauseCadence: string; save: string; cancelEdit: string; saved: string; cadenceRangeError: string; timeFormatError: string; updateFailed: string; daysUnit: string; editCadence: string; collapse: string; daySun: string; dayMon: string; dayTue: string; dayWed: string; dayThu: string; dayFri: string; daySat: string; selectEdition: string; noReadyEditions: string; pickTime: string; scheduledHint: string; conflict: string; conflicts: string }
  automations: { workflows: string; crons: string; eventsToday: string; successRate: string; lastIncident: string; active: string; disabled: string; noRuns: string; activityFeed: string }
  audience: { uniqueSubscribers: string; confirmedSubscribers: string; pendingSubscribers: string; subscriptions: string; netGrowth: string; churnRate: string; lgpdConsent: string; subscriber: string; types: string; engagement: string; showing: string; of: string; prevPage: string; nextPage: string }
  common: { allTypes: string; updatedJustNow: string; showMore: string; undo: string; moved: string; couldntMove: string; edit: string; newsletters: string; editions: string; perMonth: string }
  slotPicker: {
    title: string
    subtitle: string
    selectSlot: string
    showMore: string
    allSlotsFull: string
    scheduleAsSpecial: string
    or: string
    confirm: string
    confirmSwap: string
    cancel: string
    slotTaken: string
    specialEdition: string
    cadenceEdition: string
    occupied: string
    swap: string
  }
  cadenceConfig: {
    patternType: string
    daily: string
    dailyWeekdays: string
    weekly: string
    biweekly: string
    everyNDays: string
    monthlyDay: string
    monthlyLastDay: string
    monthlyWeekday: string
    monthlyLastWeekday: string
    quarterly: string
    preview: string
    nextDates: string
    sendTime: string
    noSlotsIn365: string
    interval: string
    day: string
    days: string
    week: string
    weekday: string
    months: string
    ordinals: [string, string, string, string]
  }
  slotStates: {
    missed: string
    failed: string
    sent: string
    sending: string
    filled: string
    emptyFuture: string
    cancelled: string
  }
  typeDrawer: {
    createTitle: string
    editTitle: string
    sectionEssentials: string
    sectionLanding: string
    sectionAppearance: string
    sectionSchedule: string
    nameLabel: string
    namePlaceholder: string
    taglineLabel: string
    taglinePlaceholder: string
    localeLabel: string
    slugLabel: string
    slugPreview: string
    slugWarning: string
    badgeLabel: string
    badgePlaceholder: string
    badgeHint: string
    descriptionLabel: string
    descriptionPlaceholder: string
    promiseLabel: string
    promiseAdd: string
    promiseMax: string
    promiseItemPlaceholder: string
    colorLabel: string
    colorDarkLabel: string
    colorDarkHint: string
    ogImageLabel: string
    ogImagePlaceholder: string
    uploadImage: string
    uploadDragDrop: string
    uploadFormats: string
    uploadUploading: string
    uploadOr: string
    uploadMaxError: string
    uploadFormatError: string
    clearColor: string
    removeImage: string
    statusActive: string
    statusPaused: string
    moveUp: string
    moveDown: string
    removeItem: string
    close: string
    valRequired: string
    valMinChars: string
    valMaxChars: string
    valInvalidFormat: string
    valReservedSlug: string
    valInvalidHex: string
    valHttpsRequired: string
    valSlugInUse: string
    typeNotFound: string
    unknownError: string
    typeNameToConfirm: string
    scheduleLink: string
    dangerZone: string
    deleteButton: string
    deleteConfirmEmpty: string
    deleteConfirmDeps: string
    deleteNameMismatch: string
    createButton: string
    saveButton: string
    creating: string
    saving: string
    cancel: string
    toastCreated: string
    toastSaved: string
    toastDeleted: string
    sectionLinkTag: string
    linkTagLabel: string
    linkTagPlaceholder: string
    linkTagNone: string
    linkTagSyncHint: string
    linkTagUnlink: string
    linkTagLoading: string
    unsavedTitle: string; unsavedMessage: string; keepEditing: string; discardClose: string
    slugAutoLabel: string
    ogDefaultLabel: string; ogDefaultBadge: string; ogOverrideHint: string
  }
  testCenter: {
    template: string
    edition: string
    locale: string
    sendTest: string
    pageStates: string
    sendTestEmail: string
    sending: string
    testSent: string
    waitCooldown: string
    rateLimited: string
    failedToSend: string
    confirmStates: string
    unsubscribeStates: string
    emailSize: string
    refresh: string
    noEditions: string
    selectType: string
    selectEdition: string
    recipientLocked: string
    summaryStats: string
    deliveringViaSes: string
    viewportDesktop: string
    viewportMobile: string
    renderingPreview: string
    renderFailed: string
    unexpectedError: string
    samplePreview: string
    templateConfirm: string
    templateWelcome: string
    templateEdition: string
    errorNoContent: string
    errorNotFound: string
    errorForbidden: string
    errorHourlyLimit: string
    sampleBadge: string
    opensNewTab: string
    statusIdea: string
    statusDraft: string
    statusReady: string
    recipientLabel: string
    recipientPlaceholder: string
    invalidEmail: string
    errorBounced: string
    errorSuppressed: string
    errorRecipientCheck: string
  }
}
