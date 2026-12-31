/**
 * The app's one real {@link GoogleSignIn}, bound to `@react-native-google-signin/google-signin`,
 * or null when no web client id was built in (then Sign in shows no Google button). Import this
 * from the composition root only; it needs the React Native runtime.
 */
import { GoogleSignin, statusCodes } from '@react-native-google-signin/google-signin';

import { GOOGLE_WEB_CLIENT_ID } from '../../config';
import { createGoogleSignIn, type GoogleSignIn } from './googleSignIn';

export const nativeGoogleSignIn: GoogleSignIn | null =
  GOOGLE_WEB_CLIENT_ID === ''
    ? null
    : createGoogleSignIn({ module: GoogleSignin, webClientId: GOOGLE_WEB_CLIENT_ID, statusCodes });
