package com.preeternal.reactnativecookiemanager

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ProfileDeletionLogicTest {
  @Test
  fun skipsDefaultAndContinuesAfterIndividualFailure() {
    val attempted = mutableListOf<String>()

    val result = collectProfileDeletions(
      profileNames = listOf("Default", "account-a", "account-b", "account-c"),
      defaultProfileName = "Default"
    ) { profile ->
      attempted += profile
      if (profile == "account-b") {
        ProfileDeletionAttempt.Failed("storage_error", "Profile is still loaded")
      } else {
        ProfileDeletionAttempt.Deleted
      }
    }

    assertEquals(listOf("account-a", "account-b", "account-c"), attempted)
    assertEquals(listOf("account-a", "account-c"), result.deleted)
    assertEquals(
      listOf(
        ProfileDeletionFailureResult(
          profile = "account-b",
          code = "storage_error",
          message = "Profile is still loaded"
        )
      ),
      result.failed
    )
  }

  @Test
  fun returnsEmptyResultWhenOnlyDefaultProfileExists() {
    val result = collectProfileDeletions(
      profileNames = listOf("Default"),
      defaultProfileName = "Default",
      deleteProfile = { error("The default profile must not be deleted") }
    )

    assertTrue(result.deleted.isEmpty())
    assertTrue(result.failed.isEmpty())
  }
}
