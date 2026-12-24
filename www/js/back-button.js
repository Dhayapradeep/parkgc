
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';

if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {

    App.addListener('backButton', () => {

        const currentPage = window.location.pathname
            .split('/')
            .pop()
            .toLowerCase();

        // Dashboard or welcome page: minimize app
        if (
            currentPage === 'dashboard.html' ||
            currentPage === 'index.html' ||
            currentPage === ''
        ) {
            App.minimizeApp();
            return;
        }

        // Login page: return to welcome page
        if (currentPage === 'login.html') {
            window.location.replace('index.html');
            return;
        }

        // All other pages, including games: return to dashboard
        window.location.replace('dashboard.html');

    });

}
