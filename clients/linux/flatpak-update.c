#include <gio/gio.h>
#include <stdio.h>

static GMainLoop *loop;
static int result = 1;
static gboolean expired = FALSE;
static void progress(GDBusConnection *bus, const gchar *sender, const gchar *path,
                     const gchar *interface, const gchar *signal, GVariant *parameters, gpointer data) {
    GVariant *info;
    guint status = 0;
    g_variant_get(parameters, "(@a{sv})", &info);
    g_variant_lookup(info, "status", "u", &status);
    if (status) {
        result = status == 2 ? 0 : status == 1 ? 2 : 1;
        if (status == 3) {
            const gchar *message = NULL;
            if (g_variant_lookup(info, "error_message", "&s", &message)) g_printerr("%s\n", message);
        }
        g_main_loop_quit(loop);
    }
    g_variant_unref(info);
}
static gboolean timeout(gpointer data) { expired = TRUE; g_printerr("Flatpak güncellemesi zaman aşımına uğradı.\n"); g_main_loop_quit(loop); return G_SOURCE_REMOVE; }
int main(void) {
    GError *error = NULL;
    GDBusConnection *bus = g_bus_get_sync(G_BUS_TYPE_SESSION, NULL, &error);
    if (!bus) goto failed;
    GVariant *reply = g_dbus_connection_call_sync(bus, "org.freedesktop.portal.Flatpak", "/org/freedesktop/portal/Flatpak",
        "org.freedesktop.portal.Flatpak", "CreateUpdateMonitor", g_variant_new("(a{sv})", NULL), G_VARIANT_TYPE("(o)"), G_DBUS_CALL_FLAGS_NONE, 15000, NULL, &error);
    if (!reply) { g_object_unref(bus); goto failed; }
    gchar *handle;
    g_variant_get(reply, "(o)", &handle); g_variant_unref(reply);
    loop = g_main_loop_new(NULL, FALSE);
    guint subscription = g_dbus_connection_signal_subscribe(bus, "org.freedesktop.portal.Flatpak", "org.freedesktop.portal.Flatpak.UpdateMonitor",
        "Progress", handle, NULL, G_DBUS_SIGNAL_FLAGS_NONE, progress, NULL, NULL);
    reply = g_dbus_connection_call_sync(bus, "org.freedesktop.portal.Flatpak", handle, "org.freedesktop.portal.Flatpak.UpdateMonitor",
        "Update", g_variant_new("(sa{sv})", "", NULL), NULL, G_DBUS_CALL_FLAGS_NONE, 30000, NULL, &error);
    if (reply) {
        g_variant_unref(reply);
        guint timer = g_timeout_add_seconds(300, timeout, NULL);
        g_main_loop_run(loop);
        if (!expired) g_source_remove(timer);
    }
    g_dbus_connection_call_sync(bus, "org.freedesktop.portal.Flatpak", handle, "org.freedesktop.portal.Flatpak.UpdateMonitor", "Close", NULL, NULL, G_DBUS_CALL_FLAGS_NONE, 5000, NULL, NULL);
    g_dbus_connection_signal_unsubscribe(bus, subscription); g_free(handle); g_main_loop_unref(loop); g_object_unref(bus);
failed:
    if (error) { g_printerr("%s\n", error->message); g_error_free(error); }
    return result;
}
