package com.codecollab.app;

import android.annotation.TargetApi;
import android.app.Activity;
import android.credentials.CredentialManager;
import android.credentials.CredentialOption;
import android.credentials.GetCredentialException;
import android.credentials.GetCredentialRequest;
import android.credentials.GetCredentialResponse;
import android.os.Bundle;
import android.os.OutcomeReceiver;
import android.util.Log;

import java.util.function.Consumer;

/**
 * Android's own "Sign in with Google" panel. Sends the same request as Google's googleid 1.1.1 library,
 * without needing the library.
 */
@TargetApi(34)
final class GoogleAccounts {
    /** The website's OAuth client, which the server checks tokens against. It is public. */
    private static final String SERVER_CLIENT_ID = "645882669671-3i02im7vbc4j0gp58fin86g4mpu9as2t.apps.googleusercontent.com";
    private static final String GOOGLE = "com.google.android.libraries.identity.googleid.";

    private GoogleAccounts() {}

    /** Shows the panel. Returns false if this phone doesn't have it. */
    static boolean pick(Activity activity, Consumer<String> signedIn, Runnable failed) {
        CredentialManager manager = activity.getSystemService(CredentialManager.class);
        if (manager == null) return false;
        Bundle data = new Bundle();
        data.putString(GOOGLE + "siwg.BUNDLE_KEY_SERVER_CLIENT_ID", SERVER_CLIENT_ID);
        data.putString(GOOGLE + "siwg.BUNDLE_KEY_NONCE", null);
        data.putString(GOOGLE + "siwg.BUNDLE_KEY_HOSTED_DOMAIN_FILTER", null);
        data.putBoolean(GOOGLE + "siwg.BUNDLE_KEY_AUTO_SELECT_ENABLED", true);
        data.putString(GOOGLE + "BUNDLE_KEY_GOOGLE_ID_TOKEN_SUBTYPE", GOOGLE + "TYPE_GOOGLE_ID_TOKEN_SIWG_CREDENTIAL");
        data.putBoolean("androidx.credentials.BUNDLE_KEY_IS_AUTO_SELECT_ALLOWED", true);
        data.putInt("androidx.credentials.BUNDLE_KEY_TYPE_PRIORITY_VALUE", 500);
        GetCredentialRequest request = new GetCredentialRequest.Builder(new Bundle())
                .addCredentialOption(new CredentialOption.Builder(GOOGLE + "TYPE_GOOGLE_ID_TOKEN_CREDENTIAL", data, data).build())
                .build();
        manager.getCredential(activity, request, null, activity.getMainExecutor(), new OutcomeReceiver<GetCredentialResponse, GetCredentialException>() {
            @Override
            public void onResult(GetCredentialResponse response) {
                if (activity.isDestroyed()) return;
                String token = response.getCredential().getData().getString(GOOGLE + "BUNDLE_KEY_ID_TOKEN");
                if (token == null) failed.run();
                else signedIn.accept(token);
            }

            @Override
            public void onError(GetCredentialException e) {
                if (activity.isDestroyed() || GetCredentialException.TYPE_USER_CANCELED.equals(e.getType())) return;
                Log.w("CodeCollab", "Google panel failed: " + e.getType() + " " + e.getMessage());
                failed.run();
            }
        });
        return true;
    }
}
