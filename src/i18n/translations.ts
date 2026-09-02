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
