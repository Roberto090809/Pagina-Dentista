package com.smileinc.admin.data

data class Appointment(
    val id: String = "",
    val patientName: String = "",
    val phone: String = "",
    val service: String = "",
    val date: String = "",
    val time: String = "",
    val notes: String = "",
    val status: String = "pending"
)

data class DayAvailability(
    val blocked: Boolean = false,
    val reason: String = "",
    val blockedSlots: Set<String> = emptySet()
)