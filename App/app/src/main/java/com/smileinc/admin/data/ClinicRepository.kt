package com.smileinc.admin.data

import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Query
import com.google.firebase.firestore.SetOptions
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await

class ClinicRepository(
    private val auth: FirebaseAuth = FirebaseAuth.getInstance(),
    private val db: FirebaseFirestore = FirebaseFirestore.getInstance()
) {
    fun currentUserEmail(): String? = auth.currentUser?.email

    suspend fun signIn(email: String, password: String) {
        auth.signInWithEmailAndPassword(email.trim(), password).await()
    }

    fun signOut() {
        auth.signOut()
    }

    fun observeAppointments(): Flow<List<Appointment>> = callbackFlow {
        val registration = db.collection("appointments")
            .orderBy("date", Query.Direction.ASCENDING)
            .addSnapshotListener { snapshot, error ->
                if (error != null) {
                    close(error)
                    return@addSnapshotListener
                }
                val list = snapshot?.documents?.map { doc ->
                    Appointment(
                        id = doc.id,
                        patientName = doc.getString("patientName").orEmpty(),
                        phone = doc.getString("phone").orEmpty(),
                        service = doc.getString("service").orEmpty(),
                        date = doc.getString("date").orEmpty(),
                        time = doc.getString("time").orEmpty(),
                        notes = doc.getString("notes").orEmpty(),
                        status = doc.getString("status").orEmpty().ifBlank { "pending" }
                    )
                }.orEmpty()
                trySend(list)
            }
        awaitClose { registration.remove() }
    }

    fun observeDayAvailability(date: String): Flow<DayAvailability> = callbackFlow {
        var blocked = false
        var reason = ""
        var slots = emptySet<String>()

        fun emitState() {
            trySend(DayAvailability(blocked = blocked, reason = reason, blockedSlots = slots))
        }

        val dayReg = db.collection("blocked_days").document(date)
            .addSnapshotListener { snap, _ ->
                blocked = snap?.getBoolean("blocked") == true
                reason = snap?.getString("reason").orEmpty()
                emitState()
            }

        val slotsReg = db.collection("blocked_slots").document(date)
            .addSnapshotListener { snap, _ ->
                @Suppress("UNCHECKED_CAST")
                val list = snap?.get("slots") as? List<String> ?: emptyList()
                slots = list.toSet()
                emitState()
            }

        awaitClose {
            dayReg.remove()
            slotsReg.remove()
        }
    }

    suspend fun setDayBlocked(date: String, blocked: Boolean, reason: String = "") {
        val ref = db.collection("blocked_days").document(date)
        if (blocked) {
            ref.set(mapOf("blocked" to true, "reason" to reason.trim())).await()
        } else {
            ref.delete().await()
        }
    }

    suspend fun toggleBlockedSlot(date: String, slot: String, block: Boolean) {
        val ref = db.collection("blocked_slots").document(date)
        val op = if (block) FieldValue.arrayUnion(slot) else FieldValue.arrayRemove(slot)
        ref.set(mapOf("slots" to op), SetOptions.merge()).await()
    }

    suspend fun updateAppointmentStatus(appointment: Appointment, newStatus: String) {
        db.collection("appointments").document(appointment.id)
            .update("status", newStatus).await()

        if (appointment.date.isNotBlank() && appointment.time.isNotBlank()) {
            val publicRef = db.collection("public_slots").document(appointment.date)
            val op = when (newStatus) {
                "confirmed" -> FieldValue.arrayUnion(appointment.time)
                "cancelled" -> FieldValue.arrayRemove(appointment.time)
                else -> null
            }
            if (op != null) {
                publicRef.set(mapOf("slots" to op), SetOptions.merge()).await()
            }
        }
    }
}