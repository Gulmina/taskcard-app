
import { useTranslation } from "react-i18next";

function SubjectCard({ subject, onOpen, onEdit, onDelete }) {
  const { t } = useTranslation();

  async function copyStudentLink() {
    const studentLink = `${window.location.origin}/student/class/${subject.id}`;

    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(studentLink);
        alert(t("studentLinkCopied"));
      } else {
        window.prompt(t("copyStudentLinkPrompt"), studentLink);
      }
    } catch (error) {
      console.error("Could not copy student link:", error);
      window.prompt(t("copyStudentLinkPrompt"), studentLink);
    }
  }

  return (
    <div className="relative rounded-xl bg-white p-6 shadow-sm">
      <div className="absolute right-4 top-4 flex items-center gap-1">
        <button
          type="button"
          onClick={onEdit}
          title={t("editSubject")}
          aria-label={t("editSubject")}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 hover:bg-blue-50 hover:text-blue-600"
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2" strokeLinecap="round"
            strokeLinejoin="round">
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z" />
          </svg>
        </button>

        <button
          type="button"
          onClick={onDelete}
          title={t("deleteSubject")}
          aria-label={t("deleteSubject")}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 hover:bg-red-50 hover:text-red-600"
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2" strokeLinecap="round"
            strokeLinejoin="round">
            <path d="M3 6h18" />
            <path d="M8 6V4h8v2" />
            <path d="m19 6-1 14H6L5 6" />
            <path d="M10 11v5" />
            <path d="M14 11v5" />
          </svg>
        </button>
      </div>

      <h4 className="pr-20 text-xl font-semibold text-gray-900">
        {subject.name}
      </h4>

      <p className="mt-2 text-sm text-gray-500">
        {t("todaysClassworkHomework")}
      </p>

      <div className="mt-6 flex flex-col gap-3">
        <button
          type="button"
          onClick={onOpen}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 font-medium text-slate-700 shadow-sm transition hover:border-slate-400 hover:bg-slate-50"
        >
          {t("todaysEntry")}
        </button>

        <button
          type="button"
          onClick={copyStudentLink}
          className="rounded-lg border border-blue-300 bg-blue-50 px-4 py-2.5 font-medium text-blue-700 transition hover:bg-blue-100"
        >
          {t("copyStudentLink")}
        </button>
      </div>
    </div>
  );
}

export default SubjectCard;
