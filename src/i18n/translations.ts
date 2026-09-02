/**
 * Bilingual strings, French and Arabic.
 *
 * Tunisian hospital staff work in both languages, and clinical software that only
 * speaks French quietly excludes part of the team. French is the default because it
 * is the working language of Tunisian surgical documentation.
 *
 * `fr` is the source of truth for the key set; `ar` is typed against it, so omitting
 * a translation is a compile error rather than an empty label discovered in an
 * operating room.
 */

export const fr = {
  // Identity
  appName: 'BlocNova',
  appTagline: 'Excellence au bloc opératoire',

  // Authentication
  authIdentifier: 'Identifiant médical',
  authIdentifierHint: 'ex : BN-10492',
  authAccessCode: "Code d'accès",
  authSignIn: 'Vérification & connexion',
  authSignOut: 'Déconnexion',
  authInvalidCredentials: "Identifiant ou code d'accès incorrect",

  // Roles
  roleChefService: 'Chef de service',
  roleSurveillant: 'Surveillant',
  roleChirurgien: 'Chirurgien',
  roleInstrumentiste: 'Instrumentiste',
  rolePanseur: 'Panseur',
  roleAgentSterilisation: 'Agent de stérilisation',

  // Navigation
  navDashboard: 'Tableau de bord',
  navSterilisation: 'Stérilisation',
  navInterventions: 'Interventions',
  navAgenda: 'Programme',
  navSupervision: 'Supervision',
  navSettings: 'Paramètres',

  // Connectivity — staff must always know whether their data has actually been saved.
  syncConnected: 'Système connecté',
  syncOffline: 'Hors ligne',
  syncPending: 'Modifications en attente de synchronisation',
  syncPendingCount: '{{count}} modification(s) en attente',

  // Shared actions
  actionConfirm: 'Confirmer',
  actionCancel: 'Annuler',
  actionValidate: 'Valider',
  actionRetry: 'Réessayer',
  actionBack: 'Retour',

  // Shared states
  stateLoading: 'Chargement…',
  stateEmpty: 'Aucune donnée',
  stateError: 'Une erreur est survenue',

  // Modules not yet built. Says so plainly rather than showing an empty list
  // that staff might read as "there is nothing scheduled today".
  modulePending: 'Module en préparation',
  modulePendingDetail: 'Cette section sera disponible dans une phase ultérieure.',

  // Sterilisation — tray lifecycle states, in the order a tray travels.
  boxEnComposition: 'En composition',
  boxASteriliser: 'À stériliser',
  boxEnCoursSterilisation: 'En cours de stérilisation',
  boxSterile: 'Stérile',
  boxEnUtilisation: 'En utilisation',
  boxContamine: 'Contaminé',
  boxPerime: 'Périmé',

  sterilTrays: 'Boîtes',
  sterilCycles: 'Cycles autoclave',
  sterilNewTray: 'Nouvelle boîte',
  sterilTrayCode: 'Code de la boîte',
  sterilTrayLabel: 'Libellé',
  sterilTrayType: 'Spécialité',
  sterilInstruments: 'Instruments',
  sterilExpectedQty: 'Quantité attendue',
  sterilObservedQty: 'Quantité constatée',
  sterilCycleCount: 'Cycles subis',
  sterilSterilisedOn: 'Dernière stérilisation',
  sterilExpiresOn: "Date d'expiration",
  sterilExpiresInDays: 'Expire dans {{count}} j',
  sterilExpired: 'Périmé',

  sterilVerify: 'Vérifier la boîte',
  sterilVerifyIntro: 'Confirmez chaque instrument avant de valider la stérilisation.',
  // Shown while the matrix is incomplete. Phrased as what remains, not as a
  // refusal, because the operator is mid-task rather than making a mistake.
  sterilVerifyRemaining: '{{count}} instrument(s) restant(s) à confirmer',
  sterilVerifyValidate: 'Valider la vérification',
  sterilVerifyDone: 'Vérification enregistrée',

  sterilStartCycle: 'Démarrer un cycle',
  sterilCloseCycle: 'Clôturer le cycle',
  sterilAutoclave: 'Autoclave',
  sterilSelectTrays: 'Boîtes à stériliser',
  sterilIndicatorPhysico: 'Contrôle physico-chimique',
  sterilIndicatorBio: 'Test biologique',
  // Both releases are required. Stated up front so a failed load is understood
  // as expected behaviour rather than a malfunction.
  sterilIndicatorHelp: 'Les deux contrôles doivent être conformes pour libérer la charge.',
  sterilTemperature: 'Température (°C)',
  sterilPressure: 'Pression (bar)',
  sterilCycleRunning: 'En cours',
  sterilCycleDone: 'Conforme',
  sterilCycleFailed: 'Non conforme',
  sterilNoTraysReady: 'Aucune boîte prête à stériliser.',

  // Settings
  settingsAccount: 'Compte',
  settingsSaved: 'Enregistré',
  settingsServerInvalid: 'Adresse invalide',
  settingsLanguage: 'Langue',
  settingsServerAddress: 'Adresse du serveur',
  settingsServerHint: 'ex : http://192.168.1.50:8000',
} as const;

export type TranslationKey = keyof typeof fr;

export const ar: Record<TranslationKey, string> = {
  appName: 'بلوك نوفا',
  appTagline: 'التميز في جناح الجراحة',

  authIdentifier: 'المعرف الطبي',
  authIdentifierHint: 'مثال: BN-10492',
  authAccessCode: 'رمز الدخول',
  authSignIn: 'التحقق وتسجيل الدخول',
  authSignOut: 'تسجيل الخروج',
  authInvalidCredentials: 'المعرف أو رمز الدخول غير صحيح',

  roleChefService: 'رئيس القسم',
  roleSurveillant: 'المشرف',
  roleChirurgien: 'الجراح',
  roleInstrumentiste: 'مساعد الجراح',
  rolePanseur: 'الممرض المضمد',
  roleAgentSterilisation: 'عون التعقيم',

  navDashboard: 'لوحة القيادة',
  navSterilisation: 'التعقيم',
  navInterventions: 'العمليات',
  navAgenda: 'البرنامج',
  navSupervision: 'الإشراف',
  navSettings: 'الإعدادات',

  syncConnected: 'النظام متصل',
  syncOffline: 'غير متصل',
  syncPending: 'تعديلات في انتظار المزامنة',
  syncPendingCount: '{{count}} تعديل في الانتظار',

  actionConfirm: 'تأكيد',
  actionCancel: 'إلغاء',
  actionValidate: 'تثبيت',
  actionRetry: 'إعادة المحاولة',
  actionBack: 'رجوع',

  stateLoading: 'جاري التحميل…',
  stateEmpty: 'لا توجد بيانات',
  stateError: 'حدث خطأ',

  modulePending: 'وحدة قيد الإعداد',
  modulePendingDetail: 'سيكون هذا القسم متاحًا في مرحلة لاحقة.',

  boxEnComposition: 'قيد التركيب',
  boxASteriliser: 'في انتظار التعقيم',
  boxEnCoursSterilisation: 'قيد التعقيم',
  boxSterile: 'معقّم',
  boxEnUtilisation: 'قيد الاستعمال',
  boxContamine: 'ملوّث',
  boxPerime: 'منتهي الصلاحية',

  sterilTrays: 'الصناديق',
  sterilCycles: 'دورات المعقّم',
  sterilNewTray: 'صندوق جديد',
  sterilTrayCode: 'رمز الصندوق',
  sterilTrayLabel: 'التسمية',
  sterilTrayType: 'الاختصاص',
  sterilInstruments: 'الأدوات',
  sterilExpectedQty: 'الكمية المتوقعة',
  sterilObservedQty: 'الكمية المسجّلة',
  sterilCycleCount: 'عدد الدورات',
  sterilSterilisedOn: 'آخر تعقيم',
  sterilExpiresOn: 'تاريخ انتهاء الصلاحية',
  sterilExpiresInDays: 'تنتهي الصلاحية خلال {{count}} يوم',
  sterilExpired: 'منتهي الصلاحية',

  sterilVerify: 'التحقق من الصندوق',
  sterilVerifyIntro: 'أكّد كل أداة قبل المصادقة على التعقيم.',
  sterilVerifyRemaining: 'بقيت {{count}} أداة للتأكيد',
  sterilVerifyValidate: 'المصادقة على التحقق',
  sterilVerifyDone: 'تم تسجيل التحقق',

  sterilStartCycle: 'بدء دورة',
  sterilCloseCycle: 'إنهاء الدورة',
  sterilAutoclave: 'المعقّم',
  sterilSelectTrays: 'الصناديق المراد تعقيمها',
  sterilIndicatorPhysico: 'المراقبة الفيزيائية الكيميائية',
  sterilIndicatorBio: 'الاختبار البيولوجي',
  sterilIndicatorHelp: 'يجب أن تكون المراقبتان مطابقتين لتحرير الحمولة.',
  sterilTemperature: 'الحرارة (°م)',
  sterilPressure: 'الضغط (بار)',
  sterilCycleRunning: 'قيد التنفيذ',
  sterilCycleDone: 'مطابق',
  sterilCycleFailed: 'غير مطابق',
  sterilNoTraysReady: 'لا يوجد صندوق جاهز للتعقيم.',

  settingsAccount: 'الحساب',
  settingsSaved: 'تم الحفظ',
  settingsServerInvalid: 'عنوان غير صالح',
  settingsLanguage: 'اللغة',
  settingsServerAddress: 'عنوان الخادم',
  settingsServerHint: 'مثال: http://192.168.1.50:8000',
};

export const translations = { fr, ar } as const;

export type Locale = keyof typeof translations;

export const localeLabels: Record<Locale, string> = {
  fr: 'Français',
  ar: 'العربية',
};
