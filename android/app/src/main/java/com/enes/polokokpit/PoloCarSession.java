package com.enes.polokokpit;

import android.content.Intent;
import android.content.res.Configuration;

import androidx.annotation.NonNull;
import androidx.car.app.Screen;
import androidx.car.app.Session;

public class PoloCarSession extends Session {
    private PoloCarScreen currentScreen;

    @NonNull
    @Override
    public Screen onCreateScreen(@NonNull Intent intent) {
        currentScreen = new PoloCarScreen(getCarContext());
        return currentScreen;
    }

    @Override
    public void onCarConfigurationChanged(@NonNull Configuration newConfiguration) {
        super.onCarConfigurationChanged(newConfiguration);
        if (currentScreen != null) {
            currentScreen.syncCarDarkMode();
        }
    }
}
