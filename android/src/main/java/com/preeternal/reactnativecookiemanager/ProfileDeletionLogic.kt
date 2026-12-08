package com.preeternal.reactnativecookiemanager

internal data class ProfileDeletionFailureResult(
  val profile: String,
  val code: String,
  val message: String
)

internal data class ProfileDeletionResult(
  val deleted: List<String>,
  val failed: List<ProfileDeletionFailureResult>
)

internal sealed class ProfileDeletionAttempt {
  data object Deleted : ProfileDeletionAttempt()

  data class Failed(
    val code: String,
    val message: String
  ) : ProfileDeletionAttempt()
}

internal fun collectProfileDeletions(
  profileNames: List<String>,
  defaultProfileName: String,
  deleteProfile: (String) -> ProfileDeletionAttempt
): ProfileDeletionResult {
  val deleted = mutableListOf<String>()
  val failed = mutableListOf<ProfileDeletionFailureResult>()

  for (name in profileNames) {
    if (name == defaultProfileName) {
      continue
    }

    when (val attempt = deleteProfile(name)) {
      ProfileDeletionAttempt.Deleted -> deleted += name
      is ProfileDeletionAttempt.Failed -> failed += ProfileDeletionFailureResult(
        profile = name,
        code = attempt.code,
        message = attempt.message
      )
    }
  }

  return ProfileDeletionResult(deleted = deleted, failed = failed)
}
