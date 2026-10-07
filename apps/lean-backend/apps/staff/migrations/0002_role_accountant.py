# 系統架構 v8：角色「行政人員」拿掉、加「會計」。原本是行政人員的員工改成會計（示範資料也是）。
from django.db import migrations, models


def office_to_accountant(apps, schema_editor):
    apps.get_model('staff', 'Employee').objects.filter(role='office').update(role='accountant')


class Migration(migrations.Migration):
    dependencies = [('staff', '0001_initial')]

    operations = [
        migrations.AlterField(
            model_name='employee',
            name='role',
            field=models.CharField(choices=[('boss', '老闆'), ('sales', '業務'), ('accountant', '會計')], max_length=10, verbose_name='角色'),
        ),
        migrations.RunPython(office_to_accountant, migrations.RunPython.noop),
    ]
