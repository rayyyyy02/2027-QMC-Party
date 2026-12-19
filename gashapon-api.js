import {initializeApp} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {initializeAppCheck,ReCaptchaEnterpriseProvider} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app-check.js";
import {getAuth,signInAnonymously,signInWithEmailAndPassword,signOut,setPersistence,browserSessionPersistence,browserLocalPersistence} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {getFunctions,httpsCallable} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-functions.js";
import {firebaseConfig} from "./firebase-config.js";
export function api(admin=false){
 const app=initializeApp(firebaseConfig,admin?"qmc-gacha-admin":"qmc-gacha-player");
 initializeAppCheck(app,{provider:new ReCaptchaEnterpriseProvider("6LffBksuAAAAADvPxjnmql5GjwyNmD2Q1HPZG1X9"),isTokenAutoRefreshEnabled:true});
 const auth=getAuth(app),call=httpsCallable(getFunctions(app,"asia-southeast1"),"qmcGacha",{timeout:140000});
 let ready=null;
 return {auth,async start(){await auth.authStateReady();if(!auth.currentUser){await setPersistence(auth,browserLocalPersistence);await signInAnonymously(auth)}},
 async login(email,password){await setPersistence(auth,browserSessionPersistence);await signInWithEmailAndPassword(auth,email,password)},
 logout:()=>signOut(auth),
 async request(mode,op,body={}){return (await call({mode,op,...body})).data}};
}
