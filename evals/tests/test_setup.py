"""Checks only that the Python project is wired up. Metric tests come with the metrics."""

import importlib


def test_package_imports():
    assert importlib.import_module("wands_eval")
