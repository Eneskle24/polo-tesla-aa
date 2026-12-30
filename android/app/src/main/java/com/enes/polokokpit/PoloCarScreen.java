package com.enes.polokokpit;

import android.app.Presentation;
import android.content.Context;
import android.graphics.Rect;
import android.graphics.drawable.ColorDrawable;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.widget.FrameLayout;

import androidx.annotation.NonNull;
import androidx.car.app.AppManager;
import androidx.car.app.CarContext;
import androidx.car.app.CarToast;
import androidx.car.app.Screen;
import androidx.car.app.SurfaceCallback;
import androidx.car.app.SurfaceContainer;
import androidx.car.app.model.Action;
import androidx.car.app.model.ActionStrip;
import androidx.car.app.model.Template;
import androidx.car.app.navigation.model.NavigationTemplate;
import androidx.lifecycle.Lifecycle;
import androidx.lifecycle.LifecycleEventObserver;
import androidx.lifecycle.LifecycleOwner;

import java.util.Locale;

public class PoloCarScreen extends Screen implements SurfaceCallback {
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private VirtualDisplay virtualDisplay;
    private Presentation presentation;
    private FrameLayout rootLayout;
    private PoloWebEngine webEngine;
    private final Rect visibleBounds = new Rect();
    private final Rect stableBounds = new Rect();
    private int surfaceWidth;
    private int surfaceHeight;

    private boolean isScrolling = false;
    private long scrollDownTime = 0L;
    private float scrollX = 0f;
    private float scrollY = 0f;

    private final Runnable endScrollRunnable = () -> {
        if (!isScrolling) return;
        isScrolling = false;
        View view = webEngine != null ? webEngine.getWebView() : null;
        if (view == null) return;
        long now = SystemClock.uptimeMillis();
        MotionEvent up = MotionEvent.obtain(scrollDownTime, now, MotionEvent.ACTION_UP, scrollX, scrollY, 0);
        up.setSource(InputDevice.SOURCE_TOUCHSCREEN);
        view.dispatchTouchEvent(up);
        up.recycle();
    };

    public PoloCarScreen(@NonNull CarContext carContext) {
        super(carContext);
        carContext.getCarService(AppManager.class).setSurfaceCallback(this);
        getLifecycle().addObserver(new LifecycleEventObserver() {
            @Override
            public void onStateChanged(@NonNull LifecycleOwner source, @NonNull Lifecycle.Event event) {
                if (event == Lifecycle.Event.ON_RESUME) {
                    if (webEngine != null) webEngine.onResume();
                    syncCarDarkMode();
                } else if (event == Lifecycle.Event.ON_PAUSE) {
                    if (webEngine != null) webEngine.onPause();
                } else if (event == Lifecycle.Event.ON_DESTROY) {
                    releaseDisplay();
                }
            }
        });
    }

    public void syncCarDarkMode() {
        boolean isDark = getCarContext().isDarkMode();
        int bgColor = isDark ? 0xFF080B10 : 0xFFD4DDE8;
        if (rootLayout != null) {
            rootLayout.setBackgroundColor(bgColor);
        }
        if (presentation != null && presentation.getWindow() != null) {
            presentation.getWindow().setBackgroundDrawable(new ColorDrawable(bgColor));
        }
        if (webEngine != null) {
            webEngine.applyDarkMode(isDark);
        }
    }

    @NonNull
    @Override
    public Template onGetTemplate() {
        Action hudAction = new Action.Builder()
                .setTitle("HUD")
                .setOnClickListener(() -> {
                    if (webEngine != null) webEngine.evalJs("document.getElementById('btn-hud-toggle')?.click()");
                })
                .build();

        ActionStrip actionStrip = new ActionStrip.Builder()
                .addAction(hudAction)
                .build();

        ActionStrip mapActionStrip = new ActionStrip.Builder()
                .addAction(Action.PAN)
                .build();

        return new NavigationTemplate.Builder()
                .setActionStrip(actionStrip)
                .setMapActionStrip(mapActionStrip)
                .setPanModeListener(isInPanMode -> {})
                .build();
    }

    @Override
    public void onSurfaceAvailable(@NonNull SurfaceContainer surfaceContainer) {
        if (surfaceContainer.getSurface() == null
                || surfaceContainer.getWidth() <= 0
                || surfaceContainer.getHeight() <= 0) {
            return;
        }

        releaseDisplay();

        DisplayManager dm = (DisplayManager) getCarContext().getSystemService(Context.DISPLAY_SERVICE);
        if (dm == null) return;

        int width = surfaceContainer.getWidth();
        int height = surfaceContainer.getHeight();
        surfaceWidth = width;
        surfaceHeight = height;
        int dpi = surfaceContainer.getDpi() > 0 ? surfaceContainer.getDpi() : 160;
        int flags = DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY
                | DisplayManager.VIRTUAL_DISPLAY_FLAG_PRESENTATION;

        try {
            openDisplay(dm, surfaceContainer, width, height, dpi, flags);
        } catch (RuntimeException failure) {
            android.util.Log.e("PoloCarScreen", "Display unavailable", failure);
            releaseDisplay();
        }
    }

    private void openDisplay(DisplayManager dm, SurfaceContainer surfaceContainer,
                             int width, int height, int dpi, int flags) {
        virtualDisplay = dm.createVirtualDisplay(
                "PoloKokpitDisplay",
                width,
                height,
                dpi,
                surfaceContainer.getSurface(),
                flags
        );

        boolean isDark = getCarContext().isDarkMode();
        int bgColor = isDark ? 0xFF080B10 : 0xFFD4DDE8;

        if (virtualDisplay == null || virtualDisplay.getDisplay() == null || !virtualDisplay.getDisplay().isValid()) {
            releaseDisplay();
            return;
        }
        presentation = new Presentation(
                getCarContext(),
                virtualDisplay.getDisplay(),
                android.R.style.Theme_Black_NoTitleBar_Fullscreen
        );
        Window window = presentation.getWindow();
        if (window != null) {
            window.addFlags(WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED);
            window.setBackgroundDrawable(new ColorDrawable(bgColor));
        }

        Context uiCtx = presentation.getContext();
        rootLayout = new FrameLayout(uiCtx);
        rootLayout.setBackgroundColor(bgColor);
        rootLayout.setPadding(0, 0, 0, 0);
        rootLayout.setFitsSystemWindows(false);

        webEngine = new PoloWebEngine(uiCtx, () ->
                CarToast.makeText(
                        getCarContext(),
                        "GPS iznini telefondaki Polo Kokpit uygulamasindan ver.",
                        CarToast.LENGTH_LONG
                ).show()
        );

        View webView = webEngine.createView();
        webView.setBackgroundColor(bgColor);
        rootLayout.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        updateWebViewBounds();
        presentation.setContentView(rootLayout);
        presentation.show();
        if (window != null) {
            window.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
        }
        if (getLifecycle().getCurrentState().isAtLeast(Lifecycle.State.RESUMED)) webEngine.onResume();
        syncCarDarkMode();
    }

    @Override
    public void onVisibleAreaChanged(@NonNull Rect visibleArea) {
        visibleBounds.set(visibleArea);
        updateWebViewBounds();
    }

    @Override
    public void onStableAreaChanged(@NonNull Rect stableArea) {
        stableBounds.set(stableArea);
        updateWebViewBounds();
    }

    private void updateWebViewBounds() {
        if (webEngine == null || surfaceWidth <= 0 || surfaceHeight <= 0) return;
        final View view = webEngine.getWebView();
        if (view == null || !(view.getLayoutParams() instanceof FrameLayout.LayoutParams)) return;
        Rect area = new Rect(0, 0, surfaceWidth, surfaceHeight);
        if (!stableBounds.isEmpty() && !area.intersect(stableBounds)) return;
        if (!visibleBounds.isEmpty() && !area.intersect(visibleBounds)) return;
        // Extend the scene behind the top action strip, preserving the other host insets.
        webEngine.setSurfaceTop(area.top);
        FrameLayout.LayoutParams params = (FrameLayout.LayoutParams) view.getLayoutParams();
        int right = surfaceWidth - area.right;
        int bottom = surfaceHeight - area.bottom;
        if (params.leftMargin == area.left && params.topMargin == 0
                && params.rightMargin == right && params.bottomMargin == bottom) return;
        params.setMargins(area.left, 0, right, bottom);
        view.setLayoutParams(params);
    }

    @Override
    public void onSurfaceDestroyed(@NonNull SurfaceContainer surfaceContainer) {
        releaseDisplay();
        visibleBounds.setEmpty();
        stableBounds.setEmpty();
    }

    @Override
    public void onClick(float x, float y) {
        View view = webEngine != null ? webEngine.getWebView() : null;
        if (view == null || view.getWidth() <= 0 || view.getHeight() <= 0) return;

        if (isScrolling) {
            mainHandler.removeCallbacks(endScrollRunnable);
            isScrolling = false;
            long now = SystemClock.uptimeMillis();
            MotionEvent cancelScroll = MotionEvent.obtain(scrollDownTime, now, MotionEvent.ACTION_UP, scrollX, scrollY, 0);
            cancelScroll.setSource(InputDevice.SOURCE_TOUCHSCREEN);
            view.dispatchTouchEvent(cancelScroll);
            cancelScroll.recycle();
        }

        float lx = x - view.getLeft();
        float ly = y - view.getTop();
        if (lx < 0 || ly < 0 || lx >= view.getWidth() || ly >= view.getHeight()) return;
        view.requestFocus();

        long downTime = SystemClock.uptimeMillis();
        MotionEvent down = MotionEvent.obtain(downTime, downTime, MotionEvent.ACTION_DOWN, lx, ly, 0);
        down.setSource(InputDevice.SOURCE_TOUCHSCREEN);
        view.dispatchTouchEvent(down);
        down.recycle();

        mainHandler.postDelayed(() -> {
            View v = webEngine != null ? webEngine.getWebView() : null;
            if (v != view) return;
            long upTime = SystemClock.uptimeMillis();
            MotionEvent up = MotionEvent.obtain(downTime, upTime, MotionEvent.ACTION_UP, lx, ly, 0);
            up.setSource(InputDevice.SOURCE_TOUCHSCREEN);
            v.dispatchTouchEvent(up);
            up.recycle();
        }, 40L);
    }

    @Override
    public void onScroll(float distanceX, float distanceY) {
        View view = webEngine != null ? webEngine.getWebView() : null;
        if (view == null || view.getWidth() <= 0 || view.getHeight() <= 0) return;

        long now = SystemClock.uptimeMillis();
        if (!isScrolling) {
            isScrolling = true;
            scrollDownTime = now;
            scrollX = view.getWidth() * 0.5f;
            scrollY = view.getHeight() * 0.5f;
            MotionEvent down = MotionEvent.obtain(scrollDownTime, now, MotionEvent.ACTION_DOWN, scrollX, scrollY, 0);
            down.setSource(InputDevice.SOURCE_TOUCHSCREEN);
            view.dispatchTouchEvent(down);
            down.recycle();
        }

        float nextX = scrollX - distanceX;
        float nextY = scrollY - distanceY;
        float margin = 24f;
        if (nextX < margin || nextX > view.getWidth() - margin || nextY < margin || nextY > view.getHeight() - margin) {
            MotionEvent up = MotionEvent.obtain(scrollDownTime, now, MotionEvent.ACTION_UP, scrollX, scrollY, 0);
            up.setSource(InputDevice.SOURCE_TOUCHSCREEN);
            view.dispatchTouchEvent(up);
            up.recycle();

            scrollDownTime = now;
            scrollX = view.getWidth() * 0.5f;
            scrollY = view.getHeight() * 0.5f;
            MotionEvent reDown = MotionEvent.obtain(scrollDownTime, now, MotionEvent.ACTION_DOWN, scrollX, scrollY, 0);
            reDown.setSource(InputDevice.SOURCE_TOUCHSCREEN);
            view.dispatchTouchEvent(reDown);
            reDown.recycle();

            nextX = Math.max(margin, Math.min(view.getWidth() - margin, scrollX - distanceX));
            nextY = Math.max(margin, Math.min(view.getHeight() - margin, scrollY - distanceY));
        }

        scrollX = nextX;
        scrollY = nextY;
        MotionEvent move = MotionEvent.obtain(scrollDownTime, now, MotionEvent.ACTION_MOVE, scrollX, scrollY, 0);
        move.setSource(InputDevice.SOURCE_TOUCHSCREEN);
        view.dispatchTouchEvent(move);
        move.recycle();

        mainHandler.removeCallbacks(endScrollRunnable);
        mainHandler.postDelayed(endScrollRunnable, 180L);
    }

    @Override
    public void onFling(float velocityX, float velocityY) {
    }

    @Override
    public void onScale(float focusX, float focusY, float scaleFactor) {
        if (webEngine == null || scaleFactor <= 0f || Math.abs(scaleFactor - 1f) < 0.01f) return;
        float deltaY = scaleFactor > 1f ? -120f : 120f;
        String js = String.format(
                Locale.US,
                "(function(){var c=document.querySelector('#car-canvas-wrap canvas');if(c){c.dispatchEvent(new WheelEvent('wheel',{deltaY:%.1f,bubbles:true,cancelable:true}));}})();",
                deltaY
        );
        webEngine.evalJs(js);
    }

    private void releaseDisplay() {
        mainHandler.removeCallbacks(endScrollRunnable);
        isScrolling = false;
        if (webEngine != null) {
            webEngine.onPause();
            webEngine.onDestroy();
            webEngine = null;
        }
        rootLayout = null;
        if (presentation != null) {
            try {
                presentation.dismiss();
            } catch (Exception ignored) {
            }
            presentation = null;
        }
        if (virtualDisplay != null) {
            try {
                virtualDisplay.release();
            } catch (Exception ignored) {
            }
            virtualDisplay = null;
        }
    }
}
