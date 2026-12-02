
import { useEffect, useState } from "react";
import FeedbackForm from "./FeedbackForm";
import { useTranslation } from "react-i18next";
import LanguageSwitcher from "./LanguageSwitcher";

import {
  collection,
  addDoc,
  getDocs,
  query,
  where,
  updateDoc,
  deleteDoc,
  doc,
} from "firebase/firestore";

import {
  ref,
  listAll,
  deleteObject,
} from "firebase/storage";


import { db, storage, auth, functions } from "../firebase";
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  signOut,
} from "firebase/auth";

import { httpsCallable } from "firebase/functions";

import AddSubject from "./AddSubject";
import SubjectCard from "./SubjectCard";
import SubjectEntry from "./SubjectEntry";

function Dashboard({ user }) {
  const { t, i18n } = useTranslation();

  const [subjects, setSubjects] = useState([]);
  const [entries, setEntries] = useState([]);

  const [showAddSubject, setShowAddSubject] = useState(false);
  const [selectedSubject, setSelectedSubject] = useState(null);
  const [selectedEntry, setSelectedEntry] = useState(null);
  const [selectedPhoto, setSelectedPhoto] = useState(null);

  const [loadingSubjects, setLoadingSubjects] = useState(false);
  const [loadingEntries, setLoadingEntries] = useState(false);

  // ACCOUNT DELETION
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  // --------------------------------------------------
  // LOAD TEACHER'S SUBJECTS
  // --------------------------------------------------

  useEffect(() => {
    async function loadSubjects() {
      if (!user?.uid) {
        setSubjects([]);
        setLoadingSubjects(false);
        return;
      }

      try {
        setLoadingSubjects(true);

        const subjectsQuery = query(
          collection(db, "subjects"),
          where("ownerId", "==", user.uid),
        );

        const querySnapshot = await getDocs(subjectsQuery);

        const loadedSubjects = querySnapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        }));

        setSubjects(loadedSubjects);
      } catch (error) {
        console.error("Error loading subjects:", error);
      } finally {
        setLoadingSubjects(false);
      }
    }

    loadSubjects();
  }, [user]);

  // --------------------------------------------------
  // LOAD TEACHER'S DAILY ENTRIES
  // --------------------------------------------------

  useEffect(() => {
    async function loadEntries() {
      if (!user?.uid) {
        setEntries([]);
        setLoadingEntries(false);
        return;
      }

      try {
        setLoadingEntries(true);

        const entriesQuery = query(
          collection(db, "dailyEntries"),
          where("ownerId", "==", user.uid),
        );

        const querySnapshot = await getDocs(entriesQuery);

        const loadedEntries = querySnapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        }));

        loadedEntries.sort((a, b) => {
          const dateA = a.entryDate || "";
          const dateB = b.entryDate || "";

          return dateB.localeCompare(dateA);
        });

        setEntries(loadedEntries);
      } catch (error) {
        console.error("Error loading daily entries:", error);
      } finally {
        setLoadingEntries(false);
      }
    }

    loadEntries();
  }, [user]);

  // --------------------------------------------------
  // ADD SUBJECT
  // --------------------------------------------------

  async function addSubject(name) {
    if (!user?.uid) {
      alert(t("teacherSignInRequired"));
      return;
    }

    try {
      const cleanName = name.trim();

      const docRef = await addDoc(collection(db, "subjects"), {
        name: cleanName,
        ownerId: user.uid,
        createdAt: new Date(),
      });

      const newSubject = {
        id: docRef.id,
        name: cleanName,
        ownerId: user.uid,
      };

      setSubjects((currentSubjects) => [
        ...currentSubjects,
        newSubject,
      ]);

      setShowAddSubject(false);
    } catch (error) {
      console.error("Error adding subject:", error);
      alert(t("saveSubjectError"));
    }
  }

  // --------------------------------------------------
  // EDIT SUBJECT NAME
  // --------------------------------------------------

  async function handleEditSubject(subject) {
    const newName = window.prompt(
      t("editSubjectPrompt"),
      subject.name,
    );

    if (newName === null) return;

    const cleanName = newName.trim();

    if (!cleanName) {
      alert(t("subjectNameRequired"));
      return;
    }

    try {
      await updateDoc(doc(db, "subjects", subject.id), {
        name: cleanName,
      });

      const relatedEntriesQuery = query(
        collection(db, "dailyEntries"),
        where("ownerId", "==", user.uid),
        where("subjectId", "==", subject.id),
      );
      const relatedEntries = await getDocs(relatedEntriesQuery);

      await Promise.all(
        relatedEntries.docs.map((entryDoc) =>
          updateDoc(entryDoc.ref, {
            subjectName: cleanName,
          }),
        ),
      );

      setSubjects((current) =>
        current.map((item) =>
          item.id === subject.id
            ? { ...item, name: cleanName }
            : item,
        ),
      );

      setEntries((current) =>
        current.map((entry) =>
          entry.subjectId === subject.id
            ? { ...entry, subjectName: cleanName }
            : entry,
        ),
      );

      alert(t("subjectUpdated"));
    } catch (error) {
      console.error("Error updating subject:", error);
      alert(t("subjectUpdateError"));
    }
  }

  // --------------------------------------------------
  // DELETE STORAGE FOLDER RECURSIVELY
  // --------------------------------------------------

  async function deleteStorageFolder(folderPath) {
    const folderRef = ref(storage, folderPath);
    const result = await listAll(folderRef);

    await Promise.all(
      result.items.map((fileRef) => deleteObject(fileRef)),
    );

    await Promise.all(
      result.prefixes.map((subfolder) =>
        deleteStorageFolder(subfolder.fullPath),
      ),
    );
  }

  // --------------------------------------------------
  // DELETE SUBJECT, ITS ENTRIES AND ITS PHOTOS
  // --------------------------------------------------

  async function handleDeleteSubject(subject) {
    const confirmed = window.confirm(
      t("confirmDeleteSubject", {
        subject: subject.name,
      }),
    );

    if (!confirmed) return;

    try {
      const relatedEntriesQuery = query(
        collection(db, "dailyEntries"),
        where("ownerId", "==", user.uid),
        where("subjectId", "==", subject.id),
      );

      const relatedEntries = await getDocs(relatedEntriesQuery);

      // Delete the subject's uploaded photos first.
      await deleteStorageFolder(`classwork/${subject.id}`);
      await deleteStorageFolder(`homework/${subject.id}`);

      // Delete all daily entries belonging to this subject.
      await Promise.all(
        relatedEntries.docs.map((entryDoc) =>
          deleteDoc(entryDoc.ref),
        ),
      );

      // Finally delete the subject itself.
      await deleteDoc(doc(db, "subjects", subject.id));

      setSubjects((current) =>
        current.filter((item) => item.id !== subject.id),
      );

      setEntries((current) =>
        current.filter((entry) => entry.subjectId !== subject.id),
      );

      alert(t("subjectDeleted"));
    } catch (error) {
      console.error("Error deleting subject:", error);
      alert(t("subjectDeleteError"));
    }
  }

  // --------------------------------------------------
  // OPEN AN EXISTING ENTRY FOR EDITING
  // --------------------------------------------------

  function handleEditEntry(entry) {
    const subject = subjects.find(
      (item) => item.id === entry.subjectId,
    );

    if (!subject) {
      alert(t("subjectNotFound"));
      return;
    }

    setSelectedEntry(entry);
    setSelectedSubject(subject);
  }

  // --------------------------------------------------
  // DELETE ONE ENTRY PHOTO
  // --------------------------------------------------

  async function deleteEntryPhoto(photoUrl) {
    if (!photoUrl) return;

    try {
      await deleteObject(ref(storage, photoUrl));
    } catch (error) {
      if (error.code !== "storage/object-not-found") {
        throw error;
      }
    }
  }

  // --------------------------------------------------
  // DELETE ONE DAILY ENTRY
  // --------------------------------------------------

  async function handleDeleteEntry(entry) {
    const confirmed = window.confirm(
      t("confirmDeleteEntry", {
        date: formatDate(entry.entryDate),
      }),
    );

    if (!confirmed) return;

    try {
      await Promise.all([
        deleteEntryPhoto(entry.classworkPhoto),
        deleteEntryPhoto(entry.homeworkPhoto),
      ]);

      await deleteDoc(doc(db, "dailyEntries", entry.id));

      setEntries((current) =>
        current.filter((item) => item.id !== entry.id),
      );

      alert(t("entryDeleted"));
    } catch (error) {
      console.error("Error deleting daily entry:", error);
      alert(t("entryDeleteError"));
    }
  }

  // --------------------------------------------------
  // FORMAT DATE
  // --------------------------------------------------

  function formatDate(dateString) {
    if (!dateString) {
      return t("unknownDate");
    }

    const date = new Date(`${dateString}T00:00:00`);

    const locale = i18n.language.startsWith("de")
      ? "de-DE"
      : "en-GB";

    return date.toLocaleDateString(locale, {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  }

  function formatMonth(dateString) {
    if (!dateString) {
      return "---";
    }

    const locale = i18n.language.startsWith("de")
      ? "de-DE"
      : "en-GB";

    return new Date(
      `${dateString}T00:00:00`,
    ).toLocaleDateString(locale, {
      month: "short",
    });
  }

  // --------------------------------------------------
  // PHOTO MODAL
  // --------------------------------------------------

  function openPhoto(photo, title, entry) {
    setSelectedPhoto({
      url: photo,
      title: title,
      subject: entry.subjectName,
      date: formatDate(entry.entryDate),
    });
  }

  function closePhoto() {
    setSelectedPhoto(null);
  }

  function printPhoto() {
    window.print();
  }

  // --------------------------------------------------
  // DELETE TEACHER ACCOUNT AND ALL ASSOCIATED DATA
  // --------------------------------------------------

  async function handleDeleteAccount(event) {
    event.preventDefault();
    setDeleteError("");

    if (!deletePassword.trim()) {
      setDeleteError(t("deleteAccountPasswordRequired"));
      return;
    }

    const currentUser = auth.currentUser;

    if (!currentUser || currentUser.uid !== user?.uid || !currentUser.email) {
      setDeleteError(t("deleteAccountReauthRequired"));
      return;
    }

    try {
      setDeletingAccount(true);

      const credential = EmailAuthProvider.credential(
        currentUser.email,
        deletePassword,
      );

      await reauthenticateWithCredential(currentUser, credential);
      await currentUser.getIdToken(true);

      const deleteMyAccount = httpsCallable(functions, "deleteMyAccount");
      await deleteMyAccount();

      await signOut(auth);
      window.location.href = "/login";
    } catch (error) {
      console.error("Error deleting teacher account:", error);

      const errorCode = error?.code || "";

      if (
        errorCode === "auth/wrong-password" ||
        errorCode === "auth/invalid-credential"
      ) {
        setDeleteError(t("deleteAccountWrongPassword"));
      } else if (errorCode === "functions/failed-precondition") {
        setDeleteError(t("deleteAccountReauthRequired"));
      } else if (errorCode === "functions/permission-denied") {
        setDeleteError(t("deleteAccountEmailNotVerified"));
      } else {
        setDeleteError(t("deleteAccountGenericError"));
      }
    } finally {
      setDeletingAccount(false);
    }
  }

  // --------------------------------------------------
  // LOGGED-OUT DASHBOARD
  // --------------------------------------------------

  if (!user) {
    return (
      <div className="min-h-screen bg-gray-100">
        <header className="border-b bg-white">
          <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-6">
            <div>
              <img
                src="/taskcard-logo.png"
                alt="TaskCard"
                className="h-20 w-auto"
              />

              <h1 className="mt-2 text-2xl font-bold text-slate-800">
                Teacher TaskCard
              </h1>

              <p className="mt-1 text-gray-500">
                {t("tagline")}
              </p>
            </div>

            <LanguageSwitcher />
          </div>
        </header>

        <main className="mx-auto flex max-w-4xl justify-center px-6 py-20">
          <div className="w-full max-w-xl rounded-2xl bg-white p-10 text-center shadow-sm">
            <h2 className="text-2xl font-bold text-gray-900">
              {t("teacherDashboard")}
            </h2>

            <p className="mt-3 text-gray-500">
              {t("signInPrompt")}
            </p>

            <button
              type="button"
              onClick={() => {
                window.location.href = "/login";
              }}
              className="mt-7 rounded-lg bg-slate-800 px-6 py-3 font-medium text-white shadow-sm transition hover:bg-slate-700"
            >
              {t("teacherLogin")}
            </button>

            <p className="mt-5 text-sm text-gray-400">
              {t("studentLinkInfo")}
            </p>
          </div>
        </main>
      </div>
    );
  }

  // --------------------------------------------------
  // SUBJECT PAGE
  // --------------------------------------------------

  if (selectedSubject !== null) {
    return (
      <SubjectEntry
        subject={selectedSubject}
        user={user}
        entryToEdit={selectedEntry}
        onBack={async () => {
          setSelectedSubject(null);
          setSelectedEntry(null);

          // Refresh entries after returning from the editor.
          try {
            const refreshedQuery = query(
              collection(db, "dailyEntries"),
              where("ownerId", "==", user.uid),
            );

            const refreshedSnapshot = await getDocs(
              refreshedQuery,
            );

            const refreshedEntries =
              refreshedSnapshot.docs.map((entryDoc) => ({
                id: entryDoc.id,
                ...entryDoc.data(),
              }));

            refreshedEntries.sort((a, b) =>
              (b.entryDate || "").localeCompare(
                a.entryDate || "",
              ),
            );

            setEntries(refreshedEntries);
          } catch (error) {
            console.error(
              "Could not refresh daily entries:",
              error,
            );
          }
        }}
      />
    );
  }

  // --------------------------------------------------
  // TEACHER DASHBOARD
  // --------------------------------------------------

  return (
    <div className="min-h-screen bg-gray-100">
      {/* HEADER */}

      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-6">
          <LanguageSwitcher />

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setDeleteError("");
                setDeletePassword("");
                setShowDeleteAccount(true);
              }}
              className="rounded-lg border border-red-200 px-4 py-3 font-medium text-red-700 transition hover:bg-red-50"
            >
              {t("deleteAccount")}
            </button>

            <button
              type="button"
              onClick={() => setShowAddSubject(true)}
              className="rounded-lg bg-slate-800 px-5 py-3 font-medium text-white shadow-sm transition hover:bg-slate-700"
            >
              + {t("addSubject")}
            </button>
          </div>
        </div>
      </header>

      {/* MAIN */}

      <main className="mx-auto max-w-7xl px-6 py-8">
        {/* ADD SUBJECT */}

        {showAddSubject && (
          <div className="mb-8">
            <AddSubject
              onAddSubject={addSubject}
              onCancel={() => setShowAddSubject(false)}
            />
          </div>
        )}

        {/* SUBJECTS */}

        <section>
          <div className="mb-5">
            <h2 className="text-2xl font-bold text-gray-900">
              {t("mySubjects")}
            </h2>

            <p className="mt-1 text-gray-500">
              {t("selectSubject")}
            </p>
          </div>

          {loadingSubjects ? (
            <div className="rounded-xl bg-white p-8 text-center text-gray-500">
              {t("loadingSubjects")}
            </div>
          ) : subjects.length === 0 ? (
            <div className="rounded-xl border border-dashed border-gray-300 bg-white p-10 text-center">
              <h3 className="text-lg font-semibold text-gray-800">
                {t("noSubjects")}
              </h3>

              <p className="mt-2 text-gray-500">
                {t("addFirstSubject")}
              </p>

              <button
                type="button"
                onClick={() => setShowAddSubject(true)}
                className="mt-5 rounded-lg bg-blue-600 px-5 py-2.5 text-white hover:bg-blue-700"
              >
                + {t("addSubject")}
              </button>
            </div>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {subjects.map((subject) => (
                <SubjectCard
                  key={subject.id}
                  subject={subject}
                  onOpen={() => {
                    setSelectedEntry(null);
                    setSelectedSubject(subject);
                  }}
                  onEdit={() => handleEditSubject(subject)}
                  onDelete={() => handleDeleteSubject(subject)}
                />
              ))}
            </div>
          )}
        </section>

        {/* DAILY ENTRIES */}

        <section className="mt-12">
          <div className="mb-5">
            <h2 className="text-2xl font-bold text-gray-900">
              {t("dailyEntries")}
            </h2>

            <p className="mt-1 text-gray-500">
              {t("previousEntries")}
            </p>
          </div>

          {loadingEntries ? (
            <div className="rounded-xl bg-white p-8 text-center text-gray-500">
              {t("loadingEntries")}
            </div>
          ) : entries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-gray-300 bg-white p-10 text-center">
              <h3 className="text-lg font-semibold text-gray-800">
                {t("noEntries")}
              </h3>

              <p className="mt-2 text-gray-500">
                {t("entriesAppear")}
              </p>
            </div>
          ) : (
            <div className="space-y-8">
              {entries.map((entry) => (
                <article
                  key={entry.id}
                  className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-md"
                >
                  {/* ENTRY HEADER */}

                  <div className="border-b bg-gray-50 px-6 py-5">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                      <div className="flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 shadow-sm">
                        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          {formatMonth(entry.entryDate)}
                        </span>

                        <span className="text-3xl font-bold text-slate-800">
                          {entry.entryDate
                            ? new Date(
                                `${entry.entryDate}T00:00:00`,
                              ).getDate()
                            : "--"}
                        </span>
                      </div>

                      <div className="min-w-0 flex-1">
                        <h3 className="text-2xl font-bold uppercase tracking-wide text-gray-900">
                          {entry.subjectName}
                        </h3>

                        <p className="mt-1 text-sm font-medium text-gray-500">
                          {formatDate(entry.entryDate)}
                        </p>
                      </div>

                      {/* EDIT AND DELETE ENTRY */}

                      <div className="ml-auto flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleEditEntry(entry)}
                          title={t("editEntry")}
                          aria-label={t("editEntry")}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 hover:bg-blue-50 hover:text-blue-600"
                        >
                          <svg
                            width="17"
                            height="17"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M12 20h9" />
                            <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z" />
                          </svg>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteEntry(entry)}
                          title={t("deleteEntry")}
                          aria-label={t("deleteEntry")}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 hover:bg-red-50 hover:text-red-600"
                        >
                          <svg
                            width="17"
                            height="17"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M3 6h18" />
                            <path d="M8 6V4h8v2" />
                            <path d="m19 6-1 14H6L5 6" />
                            <path d="M10 11v5" />
                            <path d="M14 11v5" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* CLASSWORK / HOMEWORK */}

                  <div className="grid gap-6 p-6 lg:grid-cols-2">
                    {/* CLASSWORK */}

                    <div className="rounded-xl border border-gray-200 bg-white p-5">
                      <div className="mb-4 flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-100 text-xl">
                          📚
                        </div>

                        <div>
                          <h4 className="font-bold text-gray-900">
                            {t("classworkLabel")}
                          </h4>

                          <p className="text-xs text-gray-500">
                            {t("learnedToday")}
                          </p>
                        </div>
                      </div>

                      <div className="whitespace-pre-wrap text-gray-700">
                        {entry.classwork || (
                          <span className="italic text-gray-400">
                            {t("noClasswork")}
                          </span>
                        )}
                      </div>

                      {entry.classworkPhoto && (
                        <div className="mt-5 border-t pt-5">
                          <p className="mb-3 text-sm font-semibold text-gray-500">
                            {t("classworkPhoto")}
                          </p>

                          <button
                            type="button"
                            onClick={() =>
                              openPhoto(
                                entry.classworkPhoto,
                                t("classworkPhoto"),
                                entry,
                              )
                            }
                            className="group block text-left"
                          >
                            <img
                              src={entry.classworkPhoto}
                              alt={t("classworkPhoto")}
                              className="h-32 w-32 rounded-lg border border-gray-200 object-cover shadow-sm transition group-hover:scale-105 group-hover:shadow-lg"
                            />

                            <p className="mt-2 text-sm font-medium text-blue-600">
                              {t("viewLarge")}
                            </p>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* HOMEWORK */}

                    <div className="rounded-xl border border-gray-200 bg-white p-5">
                      <div className="mb-4 flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-green-100 text-xl">
                          🏠
                        </div>

                        <div>
                          <h4 className="font-bold text-gray-900">
                            {t("homeworkLabel")}
                          </h4>

                          <p className="text-xs text-gray-500">
                            {t("homeworkDescription")}
                          </p>
                        </div>
                      </div>

                      <div className="whitespace-pre-wrap text-gray-700">
                        {entry.homework || (
                          <span className="italic text-gray-400">
                            {t("noHomework")}
                          </span>
                        )}
                      </div>

                      {entry.homeworkPhoto && (
                        <div className="mt-5 border-t pt-5">
                          <p className="mb-3 text-sm font-semibold text-gray-500">
                            {t("homeworkPhoto")}
                          </p>

                          <button
                            type="button"
                            onClick={() =>
                              openPhoto(
                                entry.homeworkPhoto,
                                t("homeworkPhoto"),
                                entry,
                              )
                            }
                            className="group block text-left"
                          >
                            <img
                              src={entry.homeworkPhoto}
                              alt={t("homeworkPhoto")}
                              className="h-32 w-32 rounded-lg border border-gray-200 object-cover shadow-sm transition group-hover:scale-105 group-hover:shadow-lg"
                            />

                            <p className="mt-2 text-sm font-medium text-blue-600">
                              {t("viewLarge")}
                            </p>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* CONTACT & FEEDBACK */}

        <FeedbackForm user={user} />
      </main>

      {/* DELETE ACCOUNT CONFIRMATION MODAL */}

      {showDeleteAccount && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-account-title"
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl"
          >
            <h2
              id="delete-account-title"
              className="text-xl font-bold text-red-700"
            >
              {t("deleteAccountTitle")}
            </h2>

            <p className="mt-4 text-sm leading-6 text-gray-700">
              {t("deleteAccountWarning")}
            </p>

            <form onSubmit={handleDeleteAccount} className="mt-6">
              <label
                htmlFor="delete-account-password"
                className="mb-2 block text-sm font-medium text-gray-700"
              >
                {t("deleteAccountPasswordPrompt")}
              </label>

              <input
                id="delete-account-password"
                type="password"
                autoComplete="current-password"
                value={deletePassword}
                onChange={(event) => setDeletePassword(event.target.value)}
                disabled={deletingAccount}
                required
                className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-900 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100 disabled:bg-gray-100"
              />

              {deleteError && (
                <p role="alert" className="mt-3 text-sm text-red-700">
                  {deleteError}
                </p>
              )}

              <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setShowDeleteAccount(false);
                    setDeletePassword("");
                    setDeleteError("");
                  }}
                  disabled={deletingAccount}
                  className="rounded-lg border border-gray-300 px-5 py-2.5 font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {t("cancel")}
                </button>

                <button
                  type="submit"
                  disabled={deletingAccount || !deletePassword.trim()}
                  className="rounded-lg bg-red-700 px-5 py-2.5 font-medium text-white shadow-sm transition hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {deletingAccount
                    ? t("deletingAccount")
                    : t("confirmDeleteAccount")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PHOTO PREVIEW MODAL */}

      {selectedPhoto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="max-h-[95vh] w-full max-w-5xl overflow-auto rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b px-6 py-4">
              <div>
                <h3 className="text-xl font-bold text-gray-900">
                  {selectedPhoto.title}
                </h3>

                <p className="mt-1 text-sm text-gray-500">
                  {selectedPhoto.subject} • {selectedPhoto.date}
                </p>
              </div>

              <button
                type="button"
                onClick={closePhoto}
                aria-label={t("close")}
                className="rounded-lg px-3 py-2 text-2xl text-gray-500 hover:bg-gray-100 hover:text-gray-900"
              >
                ×
              </button>
            </div>

            <div className="printable-photo bg-white p-8">
              <div className="print-header mb-6 text-center">
                <h1 className="text-3xl font-bold text-gray-900">
                  TaskCard
                </h1>

                <h2 className="mt-2 text-2xl font-bold text-gray-800">
                  {selectedPhoto.subject}
                </h2>

                <p className="mt-1 text-gray-500">
                  {selectedPhoto.date}
                </p>

                <p className="mt-3 text-lg font-semibold text-gray-700">
                  {selectedPhoto.title}
                </p>
              </div>

              <div className="flex justify-center">
                <img
                  src={selectedPhoto.url}
                  alt={selectedPhoto.title}
                  className="max-h-[65vh] max-w-full rounded-lg object-contain"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 border-t bg-gray-50 px-6 py-4">
              <button
                type="button"
                onClick={closePhoto}
                className="rounded-lg border border-gray-300 bg-white px-5 py-2.5 font-medium text-gray-700 hover:bg-gray-50"
              >
                {t("close")}
              </button>

              <button
                type="button"
                onClick={printPhoto}
                className="rounded-lg bg-slate-800 px-5 py-2.5 font-medium text-white shadow-sm transition hover:bg-slate-700"
              >
                🖨️ {t("printPhoto")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Dashboard;
