"use strict";

import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import {
  getFirestore,
  doc,
  getDoc,
  collection,
  addDoc,
  serverTimestamp,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

// Reemplaza estos valores con los de tu app Web en Firebase (smile-inc-atlixco).
const firebaseConfig = {
  apiKey: "AIzaSyDdkgN4DIe9z4moyir-Fp3R9q2-fhkxQ0M",
  authDomain: "smile-inc-atlixco.firebaseapp.com",
  projectId: "smile-inc-atlixco",
  storageBucket: "smile-inc-atlixco.firebasestorage.app",
  messagingSenderId: "950498179627",
  appId: "1:950498179627:web:530cbd062d62c2ece8886e",
  measurementId: "G-BCEECDKVHC"
};


const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

// ==================================
// 1. ACTUALIZAR EL AÑO DEL FOOTER
// ==================================

const currentYear = document.getElementById("currentYear");
if (currentYear) {
  currentYear.textContent = new Date().getFullYear();
}

// ==================================
// 2. ELEMENTOS DEL FORMULARIO
// ==================================

const appointmentForm = document.getElementById("appointmentForm");
const dateInput = document.getElementById("appointmentDate");
const timeSelect = document.getElementById("appointmentTime");
const formMessage = document.getElementById("formMessage");
const dateStatus = document.getElementById("dateStatus");
const submitButton = appointmentForm?.querySelector('button[type="submit"]');

const clinicPhone = "522441480428";
const SCHEDULE = { open: 9, closeWeekday: 19, closeSunday: 15 };

let currentDayState = {
  date: "",
  isBlocked: false,
  reason: "",
  blockedSlots: new Set()
};

function getClosingHour(date) {
  return date.getDay() === 0 ? SCHEDULE.closeSunday : SCHEDULE.closeWeekday;
}

function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

dateInput.min = getLocalDateString();

const calendar = flatpickr(dateInput, {
  locale: "es",
  dateFormat: "Y-m-d",
  minDate: "today",
  disableMobile: true
});

onSnapshot(collection(db, "blocked_days"), (snap) => {
  const dias = snap.docs.filter(d => d.data().blocked).map(d => d.id);
  calendar.set("disable", dias);
}, (error) => console.warn("No se pudieron leer los días bloqueados:", error));

function setDateStatus(message, isBlocked = false) {
  if (!dateStatus) return;
  dateStatus.textContent = message;
  dateStatus.classList.toggle("is-blocked", isBlocked);
}

// ==================================
// 3. CONSULTAR DISPONIBILIDAD EN FIRESTORE
// ==================================

async function fetchDayAvailability(dateStr) {
  const blockedSet = new Set();
  let isBlocked = false;
  let reason = "";

  try {
    const [daySnap, blockedSlotsSnap, publicSlotsSnap] = await Promise.all([
      getDoc(doc(db, "blocked_days", dateStr)),
      getDoc(doc(db, "blocked_slots", dateStr)),
      getDoc(doc(db, "public_slots", dateStr))
    ]);

    if (daySnap.exists()) {
      const data = daySnap.data();
      isBlocked = Boolean(data.blocked);
      reason = typeof data.reason === "string" ? data.reason.trim() : "";
    }

    if (blockedSlotsSnap.exists()) {
      const slots = blockedSlotsSnap.data().slots;
      if (Array.isArray(slots)) {
        slots.forEach((s) => blockedSet.add(s));
      }
    }

    if (publicSlotsSnap.exists()) {
      const slots = publicSlotsSnap.data().slots;
      if (Array.isArray(slots)) {
        slots.forEach((s) => blockedSet.add(s));
      }
    }
  } catch (error) {
    console.warn("No se pudo consultar disponibilidad en Firestore:", error);
    setDateStatus("Aviso: no se pudo verificar la disponibilidad en línea.", false);
  }

  return { date: dateStr, isBlocked, reason, blockedSlots: blockedSet };
}

async function updateAvailableTimes() {
  const selectedDate = dateInput.value;

  timeSelect.replaceChildren();
  const firstOption = document.createElement("option");
  firstOption.value = "";
  firstOption.textContent = "Selecciona un horario";
  timeSelect.appendChild(firstOption);

  if (!selectedDate) {
    firstOption.textContent = "Primero elige fecha";
    timeSelect.disabled = false;
    if (submitButton) submitButton.disabled = false;
    setDateStatus("");
    currentDayState = { date: "", isBlocked: false, reason: "", blockedSlots: new Set() };
    return;
  }

  timeSelect.disabled = true;
  firstOption.textContent = "Consultando disponibilidad...";
  setDateStatus("Verificando días y horarios...");

  const availability = await fetchDayAvailability(selectedDate);
  currentDayState = availability;

  timeSelect.replaceChildren();
  const optionReset = document.createElement("option");
  optionReset.value = "";

  if (availability.isBlocked) {
    optionReset.textContent = "Día ocupado (no disponible)";
    timeSelect.appendChild(optionReset);
    timeSelect.disabled = true;
    if (submitButton) submitButton.disabled = true;
    setDateStatus(
      availability.reason
        ? `Día no disponible: ${availability.reason}.`
        : "Este día está marcado como ocupado por el consultorio.",
      true
    );
    return;
  }

  timeSelect.disabled = false;
  if (submitButton) submitButton.disabled = false;
  optionReset.textContent = "Selecciona un horario";
  timeSelect.appendChild(optionReset);

  const [year, month, day] = selectedDate.split("-").map(Number);
  const chosenDate = new Date(year, month - 1, day);
  const openingHour = SCHEDULE.open;
  const closingHour = getClosingHour(chosenDate);

  const now = new Date();
  const isToday = selectedDate === getLocalDateString(now);

  for (let minutes = openingHour * 60; minutes < closingHour * 60; minutes += 30) {
    const hour = Math.floor(minutes / 60);
    const minute = minutes % 60;

    if (isToday && minutes <= now.getHours() * 60 + now.getMinutes()) {
      continue;
    }

    const slotValue = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    if (availability.blockedSlots.has(slotValue)) {
      continue;
    }

    const option = document.createElement("option");
    option.value = slotValue;
    const displayHour = hour % 12 || 12;
    const period = hour < 12 ? "a. m." : "p. m.";
    option.textContent = `${displayHour}:${String(minute).padStart(2, "0")} ${period}`;
    timeSelect.appendChild(option);
  }

  if (timeSelect.options.length === 1) {
    optionReset.textContent = "No hay horarios disponibles";
    setDateStatus("No quedan horarios libres para esta fecha.", true);
  } else {
    setDateStatus("Horarios actualizados en tiempo real.", false);
  }
}

dateInput.addEventListener("change", updateAvailableTimes);

// ==================================
// 4. GUARDAR CITA Y ABRIR WHATSAPP
// ==================================

appointmentForm.addEventListener("submit", async function (event) {
  event.preventDefault();

  if (!appointmentForm.reportValidity()) {
    return;
  }

  const patientName = document.getElementById("patientName").value.trim();
  const patientPhone = document.getElementById("patientPhone").value.trim();
  const service = document.getElementById("service").value;
  const appointmentDate = dateInput.value;
  const appointmentTime = timeSelect.value;
  const notes = document.getElementById("notes").value.trim();

  if (!appointmentDate || !appointmentTime) {
    formMessage.textContent = "Selecciona una fecha y un horario para continuar.";
    return;
  }

  // Revalidar contra Firestore por si el dentista bloqueó el día mientras el paciente llenaba el form.
  const latestState =
    currentDayState.date === appointmentDate
      ? await fetchDayAvailability(appointmentDate)
      : currentDayState;

  if (latestState.isBlocked || latestState.blockedSlots.has(appointmentTime)) {
    formMessage.textContent =
      "Ese día o horario ya no está disponible. Elige otra opción.";
    await updateAvailableTimes();
    return;
  }

  const [year, month, day] = appointmentDate.split("-").map(Number);
  const chosenDate = new Date(year, month - 1, day);
  const [hour, minute] = appointmentTime.split(":").map(Number);
  const selectedMinutes = hour * 60 + minute;
  const closingMinutes = getClosingHour(chosenDate) * 60;

  if (selectedMinutes < SCHEDULE.open * 60 || selectedMinutes >= closingMinutes) {
    formMessage.textContent = "Ese horario está fuera del horario de atención.";
    return;
  }

  if (appointmentDate < getLocalDateString()) {
    formMessage.textContent = "Selecciona una fecha de hoy o posterior.";
    return;
  }

  if (
    appointmentDate === getLocalDateString() &&
    selectedMinutes <= new Date().getHours() * 60 + new Date().getMinutes()
  ) {
    formMessage.textContent = "Ese horario ya pasó. Selecciona otro.";
    return;
  }

  if (submitButton) submitButton.disabled = true;
  formMessage.textContent = "Registrando tu solicitud...";

  try {
    await addDoc(collection(db, "appointments"), {
      patientName,
      phone: patientPhone,
      service,
      date: appointmentDate,
      time: appointmentTime,
      notes,
      status: "pending",
      createdAt: serverTimestamp()
    });
  } catch (error) {
    console.warn("No se pudo guardar en Firestore:", error);
  } finally {
    if (submitButton) submitButton.disabled = false;
  }

  const readableDate = new Intl.DateTimeFormat("es-MX", {
    day: "numeric",
    month: "long",
    year: "numeric"
  }).format(chosenDate);

  const message = [
    "Hola, Smile Inc. Quisiera solicitar una cita dental.",
    "",
    `Nombre: ${patientName}`,
    `Teléfono de contacto: ${patientPhone}`,
    `Servicio: ${service}`,
    `Fecha solicitada: ${readableDate}`,
    `Horario solicitado: ${timeSelect.options[timeSelect.selectedIndex].textContent}`,
    notes ? `Comentario: ${notes}` : "",
    "",
    "Entiendo que la cita está pendiente de confirmación."
  ].filter(Boolean).join("\n");

  const whatsappURL = `https://wa.me/${clinicPhone}?text=${encodeURIComponent(message)}`;
  window.open(whatsappURL, "_blank", "noopener,noreferrer");

  formMessage.textContent =
    "Se ha preparado tu solicitud. Revisa WhatsApp y envía el mensaje.";
});

// ==================================
// 5. MODO CLARO Y MODO OSCURO
// ==================================

const themeToggle = document.getElementById("themeToggle");
const themeIcon = document.getElementById("themeIcon");
const themeText = document.getElementById("themeText");

function applyTheme(isDark) {
  document.body.classList.toggle("dark-mode", isDark);
  themeIcon.textContent = isDark ? "☀" : "☾";
  themeText.textContent = isDark ? "Modo claro" : "Modo oscuro";
  themeToggle.setAttribute(
    "aria-label",
    isDark ? "Activar modo claro" : "Activar modo oscuro"
  );
  themeToggle.setAttribute("aria-pressed", String(isDark));
}

let savedTheme = "light";
try {
  savedTheme = localStorage.getItem("smileIncTheme") || "light";
} catch (error) {
  console.warn("No se pudo recuperar el tema guardado.");
}
applyTheme(savedTheme === "dark");

themeToggle.addEventListener("click", function () {
  const isDark = !document.body.classList.contains("dark-mode");
  applyTheme(isDark);
  try {
    localStorage.setItem("smileIncTheme", isDark ? "dark" : "light");
  } catch (error) {
    console.warn("No se pudo guardar la preferencia de tema.");
  }
});

// =====================================
// 6. MENÚ HAMBURGUESA PARA CELULARES
// =====================================

const mobileMenuToggle = document.getElementById("mobileMenuToggle");
const mainNav = document.getElementById("mainNav");

function setMobileMenu(open) {
  mainNav.classList.toggle("mobile-open", open);
  mobileMenuToggle.setAttribute("aria-expanded", String(open));
  mobileMenuToggle.setAttribute(
    "aria-label",
    open ? "Cerrar menú de navegación" : "Abrir menú de navegación"
  );
}

mobileMenuToggle.addEventListener("click", function () {
  const isOpen = mobileMenuToggle.getAttribute("aria-expanded") === "true";
  setMobileMenu(!isOpen);
});

mainNav.querySelectorAll('a[href^="#"]').forEach(function (link) {
  link.addEventListener("click", function () {
    setMobileMenu(false);
  });
});

const servicesDropdown = document.querySelector(".dropdown");

function closeDropdown() {
  servicesDropdown.removeAttribute("open");
}

servicesDropdown.querySelectorAll("a").forEach(function (link) {
  link.addEventListener("click", closeDropdown);
});

document.addEventListener("click", function (event) {
  if (!servicesDropdown.contains(event.target)) {
    closeDropdown();
  }
});

document.addEventListener("keydown", function (event) {
  if (event.key === "Escape") {
    setMobileMenu(false);
    closeDropdown();
  }
});

window.addEventListener("resize", function () {
  if (window.innerWidth > 1050) {
    setMobileMenu(false);
  }
});