import subprocess
import sys
import time
from gi.repository import Gio, GLib

path = '/org/freedesktop/portal/Flatpak'
handle = path + '/update_monitor/test/session'
interface = 'org.freedesktop.portal.Flatpak.UpdateMonitor'
xml = '''<node><interface name="org.freedesktop.portal.Flatpak">
<method name="CreateUpdateMonitor"><arg type="a{sv}" direction="in"/><arg type="o" direction="out"/></method>
</interface><interface name="org.freedesktop.portal.Flatpak.UpdateMonitor">
<method name="Update"><arg type="s" direction="in"/><arg type="a{sv}" direction="in"/></method><method name="Close"/>
<signal name="Progress"><arg type="a{sv}"/></signal></interface></node>'''
info = Gio.DBusNodeInfo.new_for_xml(xml)
bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
loop = GLib.MainLoop()
cases = [(2, 0), (1, 2), (3, 1)]
current = 0
failure = None
closed = 0

def method(connection, sender, object_path, iface, name, parameters, invocation):
    global closed
    if name == 'CreateUpdateMonitor':
        invocation.return_value(GLib.Variant('(o)', (handle,)))
    else:
        invocation.return_value(None)
        if name == 'Close':
            closed += 1
        if name == 'Update':
            def emit():
                bus.emit_signal(None, handle, interface, 'Progress', GLib.Variant('(a{sv})', ({'status': GLib.Variant('u', cases[current][0])},)))
                return False
            GLib.timeout_add(10, emit)

bus.register_object(path, info.interfaces[0], method, None, None)
bus.register_object(handle, info.interfaces[1], method, None, None)

def run_case():
    global current, failure
    child = subprocess.Popen([sys.argv[1]], stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    deadline = time.monotonic() + 10
    def poll():
        global current, failure
        code = child.poll()
        if code is None and time.monotonic() < deadline:
            return True
        if code is None:
            child.kill(); child.wait(); failure = 'Update portal timed out'
        elif code != cases[current][1] or closed != current + 1:
            failure = f'Unexpected result {code}: {child.communicate()[1].decode()}'
        if failure:
            loop.quit()
        else:
            current += 1
            if current == len(cases): loop.quit()
            else: run_case()
        return False
    GLib.timeout_add(50, poll)

def acquired(connection, name):
    run_case()

Gio.bus_own_name_on_connection(bus, 'org.freedesktop.portal.Flatpak', Gio.BusNameOwnerFlags.NONE, acquired, None)
loop.run()
assert failure is None, failure
assert current == 3
print('Flatpak update portal: success, no-update and failure paths passed.')
